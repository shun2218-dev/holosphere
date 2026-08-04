/**
 * Database-level tag normalization pipeline (local CLI).
 *
 * The historical backfill is complete, but the LLM fragmented topical sub-tags:
 * the same game/event is spelled three ways (`Minecraft` / `マイクラ` /
 * `マインクラフト`), width/casing drifts (`ＷＮＦ` / `WNF`), and recurring event
 * names get dropped entirely. This batch fixes that *deterministically, once*, at
 * the database level — never in the prompt (LLMs are inconsistent) and never in
 * the read/view layer (per-request grouping would wreck the timeline queries).
 *
 * It is strictly NON-DESTRUCTIVE and idempotent:
 *
 *   1. Snapshot — copy each stream's current `tags` into `raw_tags` ONCE (only
 *      where `raw_tags` is still empty). `raw_tags` is the immutable record of
 *      the LLM's original output; everything downstream is rebuilt from it, so a
 *      re-run never loses information and the canonical `tags` can be regenerated.
 *   2. Analyse — stream the corpus in id-keyed CHUNKS (never loading every row at
 *      once) to tally raw-tag frequencies and recurring title-bracket strings.
 *   3. Decide — `buildAliasMap` folds spelling variants into one canonical tag,
 *      guarded by `isSafeToMerge` so numbered sequences (`…サバイバル` vs
 *      `…サバイバル2`) never collapse, while the controlled-vocabulary categories
 *      pass through untouched. Recurring `【…】`/`［…］` strings that clear the noise
 *      filter (no categories, talent names, or `…/ホロライブ` host tags) become
 *      addable series tags. The alias map is persisted to `tag_aliases` for audit.
 *   4. Rewrite — stream the corpus again in chunks, mapping each row's `raw_tags`
 *      through the alias map and *adding* (never overwriting) any recurring series
 *      tag its title carries, writing only the rows that actually change.
 *
 * Like `src/scripts/seed-historical.ts`, this is a standalone Node script: it
 * builds its own node-postgres Drizzle client from `.env.local` rather than
 * importing the `server-only` `@/db/client`, and reuses the pure normalization
 * *logic* from `@/ingestion/tags` so the rules stay unit-testable.
 *
 * Usage:
 *   npx tsx src/scripts/normalize-tags.ts [options]
 *
 * Options:
 *   --dry-run                 Analyse + report, but write nothing (no snapshot,
 *                             no aliases, no rewrites).
 *   --chunk <n>               Rows per batch for the streaming scans (default 1000).
 *   --bracket-threshold <n>   Min title occurrences for a bracket string to count
 *                             as a recurring series tag (default 5).
 *   --help                    Show this help.
 *
 * Required env (.env.local): POSTGRES_URL.
 * Set ENV_FILE=.env.production to load a different env file (e.g. to target prod).
 */
import { config } from 'dotenv';
import { asc, gt, sql } from 'drizzle-orm';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';

import { schema, streams, tagAliases, talents } from '@/db/schema';
import { STREAM_CATEGORIES } from '@/domain/tag/tags';
import {
  type AliasDecision,
  applyNormalization,
  BRACKET_STOPWORDS,
  buildAliasMap,
  canonicalizeTag,
  extractBracketTags,
  KNOWN_SERIES,
  normalizeTagKey,
  SERIES_HASHTAGS,
  selectSeriesTags,
  type TagPolicy,
} from '@/ingestion/tags';

// Default to .env.local; set ENV_FILE=.env.production to target another DB.
config({ path: process.env.ENV_FILE ?? '.env.local' });

const DEFAULT_CHUNK_SIZE = 1000;
const DEFAULT_BRACKET_THRESHOLD = 5;
/** Postgres caps bound params per statement (~65535); 3 cols → keep inserts well under. */
const ALIAS_INSERT_CHUNK = 1000;

type Db = NodePgDatabase<typeof schema>;

// --------------------------------------------------------------------------
// CLI
// --------------------------------------------------------------------------

interface CliOptions {
  dryRun: boolean;
  chunkSize: number;
  bracketThreshold: number;
}

const HELP = `Normalize fragmented stream tags into canonical tags (non-destructive).

  npx tsx src/scripts/normalize-tags.ts [options]

  --dry-run                 Analyse + report only; write nothing.
  --chunk <n>               Rows per streaming batch (default: ${DEFAULT_CHUNK_SIZE}).
  --bracket-threshold <n>   Min title occurrences for a 【…】/［…］ string to be
                            treated as a recurring series tag (default: ${DEFAULT_BRACKET_THRESHOLD}).
  --help                    Show this help.

  Required env (.env.local): POSTGRES_URL.
  Env file: defaults to .env.local; set ENV_FILE=.env.production to override.
`;

function parseArgs(argv: string[]): CliOptions {
  let dryRun = false;
  let chunkSize = DEFAULT_CHUNK_SIZE;
  let bracketThreshold = DEFAULT_BRACKET_THRESHOLD;

  const nextInt = (i: number, flag: string): number => {
    const value = argv[i + 1];
    if (value === undefined || value.startsWith('--')) throw new Error(`Missing value for ${flag}`);
    const parsed = Number.parseInt(value, 10);
    if (!Number.isInteger(parsed) || parsed <= 0)
      throw new Error(`${flag} must be a positive integer`);
    return parsed;
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    switch (arg) {
      case '--help':
      case '-h':
        console.log(HELP);
        process.exit(0);
        break;
      case '--dry-run':
        dryRun = true;
        break;
      case '--chunk':
        chunkSize = nextInt(i, arg);
        i += 1;
        break;
      case '--bracket-threshold':
        bracketThreshold = nextInt(i, arg);
        i += 1;
        break;
      default:
        throw new Error(`Unknown option: ${arg}`);
    }
  }

  return { dryRun, chunkSize, bracketThreshold };
}

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set — add it to .env.local`);
  return value;
}

// --------------------------------------------------------------------------
// Streaming scan — id-keyset pagination so we never hold the whole table
// --------------------------------------------------------------------------

interface StreamRow {
  id: string;
  title: string;
  tags: string[];
  rawTags: string[];
}

/**
 * Walk every stream in ascending-id chunks, invoking `onChunk` per batch. Keyset
 * pagination (`id > cursor`) keeps memory flat regardless of table size and is
 * stable even while the rewrite pass updates the `tags` column (ids never move).
 */
async function scanStreams(
  db: Db,
  chunkSize: number,
  onChunk: (rows: StreamRow[]) => Promise<void>,
): Promise<number> {
  let cursor = '';
  let total = 0;
  for (;;) {
    const rows = await db
      .select({
        id: streams.id,
        title: streams.title,
        tags: streams.tags,
        rawTags: streams.rawTags,
      })
      .from(streams)
      .where(gt(streams.id, cursor))
      .orderBy(asc(streams.id))
      .limit(chunkSize);
    if (rows.length === 0) break;
    await onChunk(rows);
    total += rows.length;
    cursor = rows[rows.length - 1].id;
    if (rows.length < chunkSize) break;
  }
  return total;
}

/** The LLM's original tags for a row: the immutable snapshot, falling back to the
 *  live column when the snapshot has not been taken yet (e.g. under --dry-run). */
const sourceTags = (row: StreamRow): string[] => (row.rawTags.length > 0 ? row.rawTags : row.tags);

const arraysEqual = (a: readonly string[], b: readonly string[]): boolean =>
  a.length === b.length && a.every((value, index) => value === b[index]);

// --------------------------------------------------------------------------
// Bracket tallying
// --------------------------------------------------------------------------

interface BracketTally {
  /** Per spelling → count, so the most common spelling can be chosen as canonical. */
  displays: Map<string, number>;
  total: number;
}

/** Most frequent spelling, tie-broken shortest then lexicographically (deterministic). */
function dominantSpelling(displays: ReadonlyMap<string, number>): string {
  let best = '';
  let bestCount = -1;
  for (const [display, count] of displays) {
    if (
      count > bestCount ||
      (count === bestCount &&
        (display.length < best.length || (display.length === best.length && display < best)))
    ) {
      best = display;
      bestCount = count;
    }
  }
  return best;
}

// --------------------------------------------------------------------------
// Main
// --------------------------------------------------------------------------

const message = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));
  const connectionString = requireEnv('POSTGRES_URL');
  const pool = new Pool({ connectionString });
  const db = drizzle(pool, { schema });

  console.log(
    `Tag normalization — chunk ${options.chunkSize}, bracket-threshold ${options.bracketThreshold}` +
      `${options.dryRun ? ' (dry run — no writes)' : ''}.`,
  );

  try {
    // 1. Snapshot the LLM's original tags into raw_tags, once, before any rewrite.
    if (!options.dryRun) {
      const snapshot = await db
        .update(streams)
        .set({ rawTags: sql`${streams.tags}` })
        .where(sql`cardinality(${streams.rawTags}) = 0 AND cardinality(${streams.tags}) > 0`)
        .returning({ id: streams.id });
      console.log(`  snapshot: copied tags → raw_tags for ${snapshot.length} stream(s).`);
    }

    // Guardrails: the controlled vocabulary is folded to its official spelling and
    // never merged; talent names + boilerplate are never re-imported as a series.
    const talentRows = await db.select({ name: talents.name }).from(talents);
    const policy: TagPolicy = {
      categories: new Map(STREAM_CATEGORIES.map((c) => [normalizeTagKey(c), c])),
      blockedKeys: new Set([
        ...BRACKET_STOPWORDS.map(normalizeTagKey),
        ...talentRows.map((r) => normalizeTagKey(r.name)),
      ]),
      allowedHashtags: new Set(SERIES_HASHTAGS.map(normalizeTagKey)),
      knownSeries: KNOWN_SERIES,
    };

    // 2. Analyse: tally raw-tag frequencies + recurring bracket strings, in chunks.
    const tagFreq = new Map<string, number>();
    const bracketTallies = new Map<string, BracketTally>();
    const scanned = await scanStreams(db, options.chunkSize, async (rows) => {
      for (const row of rows) {
        for (const tag of sourceTags(row)) {
          const cleaned = tag.normalize('NFKC').trim();
          if (cleaned) tagFreq.set(cleaned, (tagFreq.get(cleaned) ?? 0) + 1);
        }
        for (const bracket of extractBracketTags(row.title)) {
          const key = normalizeTagKey(bracket);
          if (!key) continue;
          let tally = bracketTallies.get(key);
          if (!tally) {
            tally = { displays: new Map(), total: 0 };
            bracketTallies.set(key, tally);
          }
          tally.displays.set(bracket, (tally.displays.get(bracket) ?? 0) + 1);
          tally.total += 1;
        }
      }
    });

    // 3. Decide: pick recurring, noise-free bracket series; build the alias map.
    const bracketStats = new Map<string, { display: string; count: number }>();
    for (const [key, tally] of bracketTallies) {
      bracketStats.set(key, { display: dominantSpelling(tally.displays), count: tally.total });
    }
    const seriesCanonicals = selectSeriesTags(bracketStats, options.bracketThreshold, policy);
    const aliasMap = buildAliasMap(tagFreq, policy);
    // Tags unseen during analysis still resolve via the synonym seed.
    const resolve = (tag: string): string => aliasMap.get(tag)?.canonical ?? canonicalizeTag(tag);

    const remaps = [...aliasMap.entries()].filter(([alias, d]) => d.canonical !== alias);
    console.log(
      `  analysed ${scanned} stream(s): ${tagFreq.size} distinct raw tag(s), ` +
        `${remaps.length} alias remap(s), ${seriesCanonicals.size} recurring bracket series.`,
    );
    if (options.dryRun && seriesCanonicals.size > 0) {
      console.log(`  sample series tags: ${[...seriesCanonicals].slice(0, 30).join(', ')}`);
    }

    // 4. Persist the alias map (replace wholesale; it is small and fully re-derivable).
    if (!options.dryRun) {
      await db.transaction(async (tx) => {
        await tx.delete(tagAliases);
        const rows = remaps.map(([alias, d]: [string, AliasDecision]) => ({
          alias,
          canonical: d.canonical,
          source: d.source,
        }));
        for (let i = 0; i < rows.length; i += ALIAS_INSERT_CHUNK) {
          await tx.insert(tagAliases).values(rows.slice(i, i + ALIAS_INSERT_CHUNK));
        }
      });
      console.log(`  persisted ${remaps.length} alias row(s) to tag_aliases.`);
    } else if (remaps.length > 0) {
      console.log('  sample alias remaps:');
      for (const [alias, d] of remaps.slice(0, 25)) {
        console.log(`    ${alias}  →  ${d.canonical}  (${d.source})`);
      }
    }

    // 5. Rewrite: stream again, mapping raw_tags → canonical tags, writing changes only.
    let rewritten = 0;
    let sampledRewrites = 0;
    await scanStreams(db, options.chunkSize, async (rows) => {
      const changed: Array<{ id: string; tags: string[] }> = [];
      for (const row of rows) {
        const next = applyNormalization(
          sourceTags(row),
          row.title,
          resolve,
          seriesCanonicals,
          policy,
        );
        if (next.length === 0 || arraysEqual(next, row.tags)) continue;
        changed.push({ id: row.id, tags: next });
        if (options.dryRun && sampledRewrites < 25) {
          console.log(`    ${row.id}: [${row.tags.join(', ')}]  →  [${next.join(', ')}]`);
          sampledRewrites += 1;
        }
      }
      rewritten += changed.length;
      if (!options.dryRun && changed.length > 0) {
        await db.transaction(async (tx) => {
          for (const { id, tags } of changed) {
            await tx.update(streams).set({ tags }).where(sql`${streams.id} = ${id}`);
          }
        });
      }
    });

    console.log(
      `\n${options.dryRun ? 'DRY RUN — nothing written. ' : 'Done. '}` +
        `${options.dryRun ? `would rewrite ${rewritten}` : `rewrote ${rewritten}`} of ${scanned} stream(s).`,
    );
  } finally {
    await pool.end();
  }
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error('Tag normalization failed:', message(error));
    process.exit(1);
  });

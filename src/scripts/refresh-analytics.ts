/**
 * Derived-analytics sweep — title-term frequencies (Phase 1–2).
 *
 * Rebuilds `talent_terms`: for every talent, the top-{@link TOP_N} most frequent
 * words across the titles of the streams they hosted, with a detected language
 * bucket. Implements `docs/YOUTUBE_ANALYTICS_SPEC.md` §3.4 / §4.3 / §5.2.
 *
 *   1. SELECT talents             — id + generation (→ branch → Latin language).
 *   2. scan streams in id-chunks  — keyset pagination keeps memory flat; only the
 *                                   per-talent term *counts* are retained, never
 *                                   the raw titles.
 *   3. accumulate term counts     — `Intl.Segmenter` for spaceless Japanese, word
 *                                   boundaries for EN/ID (see `_terms.ts`).
 *   4. tx per talent: rebuild     — DELETE the talent's rows then INSERT its top-N
 *                                   (delete-then-insert in one transaction), so the
 *                                   job is idempotent and safe to re-run/overlap.
 *
 * **Zero YouTube API calls** — titles are already in `streams.title`; this job does
 * no external I/O at all (so it needs no `YOUTUBE_API_KEY`, only `POSTGRES_URL`).
 * It runs nightly *after* the metrics sweep so it reads fresh data.
 *
 * Like `src/scripts/refresh-metrics.ts`, this is a standalone Node script: it builds
 * its own node-postgres Drizzle client from `POSTGRES_URL` rather than importing the
 * `server-only` `@/db/client`, so it runs under tsx in CI. The multi-language
 * extraction logic lives in the pure, unit-tested `./_terms` module.
 *
 * Usage:   npx tsx src/scripts/refresh-analytics.ts
 * Env:     POSTGRES_URL  (loaded from .env.local for local runs; provided directly
 *          by the GitHub Actions job in CI). Optional: MAX_DB_FAILED threshold.
 */
import { config } from 'dotenv';
import { asc, eq, gt } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';

import { schema, streams, talents, talentTerms } from '@/db/schema';
import { GENERATION_BRANCH, type GenerationId } from '@/domain/types';

import { accumulateTerms, type LatinLang, type TermCount, topTerms } from './_terms';

// Default to .env.local; set ENV_FILE=.env.production to target another DB.
config({ path: process.env.ENV_FILE ?? '.env.local' });

/** Terms kept per talent (spec §4.3: "top-~50 terms per talent"). */
const TOP_N = 50;
/** Rows per keyset page when scanning streams — bounds memory, table-size-agnostic. */
const SCAN_CHUNK = 1000;

const message = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set — add it to .env.local (or the job env)`);
  return value;
}

/** Read a positive-integer threshold from the env, falling back to `fallback`. */
function threshold(name: string, fallback: number): number {
  const parsed = Number.parseInt(process.env[name] ?? '', 10);
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : fallback;
}

/**
 * Which language Latin-script terms are labelled as. A single token cannot be told
 * apart EN-vs-ID, but the *hosting talent's* hololive branch can: ID branch → 'id',
 * everything else (JP / DEV_IS / EN) → 'en'. Japanese-script terms are always 'ja'
 * regardless of branch (decided by script in `_terms.ts`).
 */
function latinLangFor(generation: GenerationId): LatinLang {
  return GENERATION_BRANCH[generation] === 'ID' ? 'id' : 'en';
}

type Db = ReturnType<typeof drizzle<typeof schema>>;

interface Counts {
  /** Talents in the roster (each gets its term set rebuilt). */
  talents: number;
  /** Stream rows scanned. */
  streamsScanned: number;
  /** Talents that ended up with ≥1 kept term. */
  talentsWithTerms: number;
  /** Total `talent_terms` rows written. */
  termsWritten: number;
  /** Talents whose rebuild transaction rejected (the DB should never reject this). */
  dbFailed: number;
}

/**
 * Walk every stream in ascending-id chunks, invoking `onChunk` per batch. Keyset
 * pagination (`id > cursor`) keeps memory flat regardless of table size (mirrors
 * `normalize-tags.ts`); ids never move, so the scan is stable.
 */
async function scanStreams(
  db: Db,
  onChunk: (rows: Array<{ id: string; title: string; hostId: string }>) => void,
): Promise<number> {
  let cursor = '';
  let total = 0;
  for (;;) {
    const rows = await db
      .select({ id: streams.id, title: streams.title, hostId: streams.hostId })
      .from(streams)
      .where(gt(streams.id, cursor))
      .orderBy(asc(streams.id))
      .limit(SCAN_CHUNK);
    if (rows.length === 0) break;
    onChunk(rows);
    total += rows.length;
    cursor = rows[rows.length - 1].id;
    if (rows.length < SCAN_CHUNK) break;
  }
  return total;
}

async function main(): Promise<void> {
  const connectionString = requireEnv('POSTGRES_URL');
  const maxDbFailed = threshold('MAX_DB_FAILED', 1);

  const pool = new Pool({ connectionString, max: 5 });
  const db = drizzle(pool, { schema });

  const counts: Counts = {
    talents: 0,
    streamsScanned: 0,
    talentsWithTerms: 0,
    termsWritten: 0,
    dbFailed: 0,
  };

  try {
    // Preload the roster: id → Latin language (from branch). Every talent is
    // rebuilt — including those whose streams all vanished — so stale terms are
    // cleared rather than left dangling.
    const roster = await db
      .select({ id: talents.id, generation: talents.generation })
      .from(talents);
    counts.talents = roster.length;
    if (roster.length === 0) {
      console.log('No talents in the DB — nothing to refresh.');
      return;
    }
    const latinLangById = new Map(roster.map((t) => [t.id, latinLangFor(t.generation)]));

    // Accumulate per-talent term counts while streaming titles (counts only — the
    // titles themselves are never all held in memory).
    const termsByTalent = new Map<string, Map<string, TermCount>>();
    counts.streamsScanned = await scanStreams(db, (rows) => {
      for (const row of rows) {
        const latinLang = latinLangById.get(row.hostId);
        if (latinLang === undefined) continue; // host not in roster (shouldn't happen via FK)
        let talentCounts = termsByTalent.get(row.hostId);
        if (!talentCounts) {
          talentCounts = new Map();
          termsByTalent.set(row.hostId, talentCounts);
        }
        accumulateTerms(talentCounts, row.title, latinLang);
      }
    });

    console.log(
      `Scanned ${counts.streamsScanned} stream(s) across ${counts.talents} talent(s); ` +
        `rebuilding talent_terms (top-${TOP_N} per talent)…`,
    );

    // Rebuild each talent's terms in its own transaction (delete-then-insert). Per
    // talent so one bad row never abandons the whole sweep; idempotent on re-run.
    for (const talentId of latinLangById.keys()) {
      const talentCounts = termsByTalent.get(talentId);
      const rows = (talentCounts ? topTerms(talentCounts, TOP_N) : []).map((t) => ({
        talentId,
        term: t.term,
        lang: t.lang,
        count: t.count,
      }));

      try {
        await db.transaction(async (tx) => {
          await tx.delete(talentTerms).where(eq(talentTerms.talentId, talentId));
          if (rows.length > 0) await tx.insert(talentTerms).values(rows);
        });
        if (rows.length > 0) {
          counts.talentsWithTerms += 1;
          counts.termsWritten += rows.length;
        }
      } catch (error) {
        counts.dbFailed += 1;
        console.warn(`! rebuild failed for talent ${talentId} — ${message(error)}`);
      }
    }
  } finally {
    await pool.end();
  }

  console.log(
    `\nDone. talents=${counts.talents} streamsScanned=${counts.streamsScanned} ` +
      `talentsWithTerms=${counts.talentsWithTerms} termsWritten=${counts.termsWritten} ` +
      `dbFailed=${counts.dbFailed}`,
  );

  // Fail the job (and so notify) on a threshold breach — mirrors refresh-metrics.ts.
  if (counts.dbFailed >= maxDbFailed) {
    throw new Error(`Threshold breach: dbFailed=${counts.dbFailed} (≥ ${maxDbFailed})`);
  }
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error('Analytics refresh failed:', message(error));
    process.exit(1);
  });

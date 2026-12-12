/**
 * Re-classification harness for existing rows (`repair-tags`) — issue #203.
 *
 * BACKGROUND: the historical backfill labelled ~90k rows with the pre-#206
 * extraction prompt, which let announcements, after-talks, and chat streams
 * into `cover`/`original` (false positives that pollute /music and its song
 * hubs) and left some real releases without a music category (false
 * negatives). #201/#206 hardened the prompt for NEW ingests only; this script
 * re-runs that hardened prompt over the candidate population using ONLY
 * persisted metadata (title + stored description + duration — **no YouTube API
 * calls**) and applies the conservative diff policy of `_repair-tags.ts`.
 *
 * PERMANENCE (the #203 ruling): `--apply` writes the corrected tag set to BOTH
 * `tags` and `raw_tags`. `raw_tags` remains "the latest LLM extraction's raw
 * output" — the repair IS a fresh extraction — so a later `normalize-tags`
 * rebuild (raw_tags → tags) preserves the correction instead of reverting it,
 * and the pre-repair state is preserved in the audit plan file. Recommended
 * sequence after an apply: `normalize-tags` (re-adds aliases/series tags on the
 * corrected base) → `refresh-analytics` (rebuilds music_songs/rankings).
 *
 * SAFETY (mirrors `repair-collab.ts`):
 *   - DRY-RUN BY DEFAULT. Nothing is written unless `--apply` is passed.
 *   - The full plan is ALWAYS written to a timestamped JSON audit file — the
 *     trail and the data needed to reverse any change.
 *   - On `--apply`, all writes run in ONE transaction (all-or-nothing).
 *   - Idempotent: re-running re-extracts, but an already-repaired row plans as
 *     `unchanged`/`music-kept-conservative` and is not rewritten.
 *   - Gemini hard-cap 429s abort the sweep early (quota guard, as in
 *     seed-historical). `--max-calls` caps the Gemini HTTP requests themselves,
 *     block-ladder attempts and HTTP retries included (#356).
 *   - A row is skipped, counted in `geminiFailed` and left unchanged if its answer
 *     is unusable. That includes an empty participant list, even if its tags are
 *     usable, because extraction checks both lists.
 *
 * Usage:
 *   npx tsx src/scripts/repair-tags.ts [options]
 *
 *   --env <file>        Env file with POSTGRES_URL + GEMINI_API_KEY (+ optional GEMINI_MODEL)
 *                       (default .env.local; use .env.production for prod).
 *   --tier <1|2|3|dance>  Candidate population (default 1):
 *                         1 = music slice ∪ title song-release signal ∪
 *                             self-declaring sub-tags (~5.7k)
 *                         2 = tier 1 ∪ singing_stream/shorts/other categories
 *                         3 = every stream (~90k)
 *                         dance = the 踊ってみた population for #189: a dance
 *                             title signal, a dance-ish tag, or a dance video
 *                             already sitting in the music slice. Much smaller
 *                             than tier 1, and it is the only population whose
 *                             rows the dance rules can act on.
 *   --ids <a,b,c>       Only these stream ids (overrides --tier; spot checks).
 *   --limit <n>         Only the first N candidates (smoke-testing).
 *   --concurrency <n>   Parallel Gemini calls (default 4).
 *   --model <name>      Gemini model (default: GEMINI_MODEL from the --env file,
 *                       then from the shell, then the shared default; #356).
 *   --max-calls <n>     Send at most N Gemini HTTP requests in total, counting
 *                       every prompt attempt and every HTTP retry (#356). Once
 *                       they are spent, the sweep stops; rows not finished are
 *                       left unchanged and are not in the plan.
 *   --apply-plan <file> Replay an AUDITED plan file instead of re-classifying:
 *                       writes exactly the rows that plan marked `apply`, with
 *                       zero Gemini calls. This is what makes the audit binding
 *                       (the rows written are the rows reviewed, not a fresh
 *                       re-roll) and it is how a sweep interrupted by a Gemini
 *                       hard cap is finished.
 *   --exclude-ids <a,b> Ids to drop from that replay — the audit's veto list.
 *   --apply             Actually write. Omit for a dry run (the default).
 *   --help              Show this help.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { parse } from 'dotenv';
import { Pool } from 'pg';

import { normalizeTags } from '@/domain/tag/tags';
import {
  DEFAULT_GEMINI_MODEL,
  type ExtractedMetadata,
  extractStreamMetadata,
  GeminiCallBudget,
  GeminiCallBudgetExceededError,
} from '@/ingestion/extract';
import { describeHardCap, type HardCapReason, HttpError, hardCapReasonOf } from '@/ingestion/retry';

import { describe, urlFromEnvFile } from './_db-env';
import {
  MUSIC_SELF_TAGS,
  pickRepairModel,
  planTagRepair,
  type RepairDecision,
  selectPlannedWrites,
  summarizeRepairPlan,
  TITLE_MUSIC_SIGNAL_PATTERN,
} from './_repair-tags';

const HELP = `Re-classify existing rows with the hardened extraction prompt (#203).
DRY-RUN by default; --apply to write (tags AND raw_tags, one transaction).

  npx tsx src/scripts/repair-tags.ts [options]

  --env <file>        Env file with POSTGRES_URL + GEMINI_API_KEY (default .env.local).
  --tier <1|2|3|dance>  Candidate population (default 1; see script header).
  --ids <a,b,c>       Only these stream ids (overrides --tier).
  --limit <n>         Only the first N candidates (smoke-testing).
  --concurrency <n>   Parallel Gemini calls (default 4).
  --model <name>      Gemini model (default: GEMINI_MODEL from the --env file,
                      then from the shell, then ${DEFAULT_GEMINI_MODEL}).
  --max-calls <n>     Send at most N Gemini HTTP requests in total, prompt
                      attempts and HTTP retries included (#356). The sweep
                      stops when they are spent.
  --apply-plan <file> Replay an audited plan file (no Gemini calls; see header).
  --exclude-ids <a,b> Ids to drop from the replay (the audit's veto list).
  --apply             Actually write. Omit for a dry run (the default).
  --help              Show this help.
`;

/** Hard-cap Gemini 429s tolerated before concluding the run cannot continue. */
const QUOTA_ABORT_THRESHOLD = 15;

const DEFAULT_CONCURRENCY = 4;

interface CliOptions {
  env: string;
  tier: 1 | 2 | 3 | 'dance';
  ids?: string[];
  limit?: number;
  concurrency: number;
  model?: string;
  maxCalls?: number;
  applyPlan?: string;
  excludeIds?: string[];
  apply: boolean;
}

function parseArgs(argv: string[]): CliOptions {
  const options: CliOptions = {
    env: '.env.local',
    tier: 1,
    concurrency: DEFAULT_CONCURRENCY,
    apply: false,
  };

  const next = (i: number, flag: string): string => {
    const value = argv[i + 1];
    if (value === undefined || value.startsWith('--')) throw new Error(`Missing value for ${flag}`);
    return value;
  };
  const nextInt = (i: number, flag: string): number => {
    const parsed = Number.parseInt(next(i, flag), 10);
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
      case '--env':
        options.env = next(i, arg);
        i += 1;
        break;
      case '--tier': {
        const raw = argv[i + 1];
        if (raw === 'dance') {
          options.tier = 'dance';
          i += 1;
          break;
        }
        const tier = nextInt(i, arg);
        if (tier !== 1 && tier !== 2 && tier !== 3) {
          throw new Error('--tier must be 1, 2, 3, or dance');
        }
        options.tier = tier;
        i += 1;
        break;
      }
      case '--ids':
        options.ids = next(i, arg)
          .split(',')
          .map((id) => id.trim())
          .filter(Boolean);
        i += 1;
        break;
      case '--limit':
        options.limit = nextInt(i, arg);
        i += 1;
        break;
      case '--concurrency':
        options.concurrency = nextInt(i, arg);
        i += 1;
        break;
      case '--model':
        options.model = next(i, arg);
        i += 1;
        break;
      case '--max-calls':
        options.maxCalls = nextInt(i, arg);
        i += 1;
        break;
      case '--apply-plan':
        options.applyPlan = next(i, arg);
        i += 1;
        break;
      case '--exclude-ids':
        options.excludeIds = next(i, arg)
          .split(',')
          .map((id) => id.trim())
          .filter(Boolean);
        i += 1;
        break;
      case '--apply':
        options.apply = true;
        break;
      default:
        throw new Error(`Unknown option: ${arg}`);
    }
  }
  return options;
}

/** Read one key from the operator env file (process.env is left untouched). */
function keyFromEnvFile(path: string, key: string): string {
  const value = optionalKeyFromEnvFile(path, key);
  if (!value) throw new Error(`No ${key} found in "${path}"`);
  return value;
}

/** Like {@link keyFromEnvFile}, but a missing or blank key is `undefined`. */
function optionalKeyFromEnvFile(path: string, key: string): string | undefined {
  const env = parse(readFileSync(path));
  return env[key]?.trim() || undefined;
}

interface CandidateRow {
  id: string;
  title: string;
  description: string | null;
  duration_min: number;
  host_id: string;
  tags: string[];
  raw_tags: string[];
  participant_ids: string[];
}

/** Bounded worker pool (same shape as seed-historical's). */
async function runPool<T>(
  items: readonly T[],
  limit: number,
  worker: (item: T) => Promise<void>,
): Promise<void> {
  let cursor = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      await worker(items[index]);
    }
  });
  await Promise.all(runners);
}

const message = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

/**
 * Replay an audited plan file: write exactly the rows it marked `apply`, minus the operator's
 * veto list. No classifier, no population query, no Gemini calls — so what lands is what was
 * reviewed, and a sweep stopped by the daily quota can still be finished.
 */
async function applyPlanFile(options: CliOptions): Promise<void> {
  const url = urlFromEnvFile(options.env, true);
  const planPath = options.applyPlan as string;
  const parsed: unknown = JSON.parse(readFileSync(planPath, 'utf8'));
  const decisions =
    parsed !== null &&
    typeof parsed === 'object' &&
    Array.isArray((parsed as { decisions?: unknown }).decisions)
      ? ((parsed as { decisions: unknown[] }).decisions as unknown[])
      : Array.isArray(parsed)
        ? (parsed as unknown[])
        : null;
  if (decisions === null) throw new Error(`${planPath} is not a repair plan (no decisions array)`);

  const { writes, excluded, skipped } = selectPlannedWrites(decisions, {
    excludeIds: options.excludeIds,
  });

  console.log(
    `Target: ${describe(url)}  (${options.env})  replaying ${planPath}` +
      `${options.apply ? '  [APPLY]' : '  [dry run]'}`,
  );
  console.log(
    `Plan entries: ${decisions.length} — writing ${writes.length}, ` +
      `excluded ${excluded.length}${excluded.length > 0 ? ` (${excluded.join(', ')})` : ''}, ` +
      `not applicable ${skipped}.`,
  );
  for (const write of writes.slice(0, 25)) {
    console.log(`  ${write.id} → ${JSON.stringify(write.tags)}`);
  }
  if (writes.length > 25) console.log(`  …and ${writes.length - 25} more.`);

  if (writes.length === 0) {
    console.log('Nothing to write.');
    return;
  }
  if (!options.apply) {
    console.log('[dry run] nothing written. Re-run with --apply to write this plan.');
    return;
  }

  const pool = new Pool({ connectionString: url, max: 4 });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    for (const write of writes) {
      await client.query('UPDATE streams SET tags = $2, raw_tags = $2 WHERE id = $1', [
        write.id,
        write.tags,
      ]);
    }
    await client.query('COMMIT');
    console.log(`\nApplied ${writes.length} row(s) in one transaction.`);
    console.log(
      'Next: normalize-tags (re-adds aliases on the corrected base), then refresh-analytics.',
    );
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));
  if (options.applyPlan !== undefined) {
    await applyPlanFile(options);
    return;
  }
  const url = urlFromEnvFile(options.env, true);
  const geminiApiKey = keyFromEnvFile(options.env, 'GEMINI_API_KEY');
  const { model, source: modelSource } = pickRepairModel({
    cli: options.model,
    envFile: optionalKeyFromEnvFile(options.env, 'GEMINI_MODEL'),
    shell: process.env.GEMINI_MODEL,
  });
  const budget =
    options.maxCalls === undefined ? undefined : new GeminiCallBudget(options.maxCalls);

  console.log(
    `Target: ${describe(url)}  (${options.env})  tier ${options.tier}, ` +
      `model "${model}" (from ${modelSource})` +
      `${budget ? `, at most ${budget.limit} Gemini requests` : ''}` +
      `${options.apply ? '  [APPLY]' : '  [dry run]'}`,
  );

  const pool = new Pool({ connectionString: url, max: Math.max(6, options.concurrency + 2) });
  try {
    // ---- Roster (id → display name) for the extraction prompt.
    const { rows: talents } = await pool.query<{ id: string; name: string }>(
      'SELECT id, name FROM talents',
    );
    const roster = new Map(talents.map((t) => [t.id, t.name]));

    // ---- Candidate population. The title-signal pattern is the SAME literal
    // alternation the unit-tested JS regex uses (dialect-neutral subset).
    const selfTags = MUSIC_SELF_TAGS.map((t) => t.toLowerCase());
    const base = `
      SELECT s.id, s.title, s.description, s.duration_min, s.host_id, s.tags, s.raw_tags,
             array_remove(array_agg(sp.talent_id), NULL) AS participant_ids
        FROM streams s
        LEFT JOIN stream_participants sp ON sp.stream_id = s.id`;
    const group = ' GROUP BY s.id ORDER BY s.id';
    let where: string;
    const params: unknown[] = [];
    if (options.ids && options.ids.length > 0) {
      params.push(options.ids);
      where = ' WHERE s.id = ANY($1::text[])';
    } else {
      const tier1 = `('cover' = ANY(s.tags) OR 'original' = ANY(s.tags)
        OR s.title ~* $1
        OR EXISTS (SELECT 1 FROM unnest(s.tags) t WHERE lower(t) = ANY($2::text[])))`;
      // The #189 dance sweep: rows that declare a dance in the title, carry a
      // dance-ish tag, or are dance videos already parked in the music slice.
      // Kept as its own population because the dance rules only fire here — and
      // re-running all of tier 1 would spend ~2× the Gemini calls for rows the
      // #203 sweep already settled.
      const danceTier = `(s.title ~ '踊ってみた'
        OR s.tags && ARRAY['dance','踊ってみた','dance cover'])`;
      if (options.tier === 1 || options.tier === 2) {
        params.push(TITLE_MUSIC_SIGNAL_PATTERN, selfTags);
      }
      where =
        options.tier === 3
          ? ''
          : options.tier === 'dance'
            ? ` WHERE ${danceTier}`
            : options.tier === 2
              ? ` WHERE ${tier1} OR s.tags && ARRAY['singing_stream','shorts','other']`
              : ` WHERE ${tier1}`;
    }
    const limit = options.limit ? ` LIMIT ${options.limit}` : '';
    const { rows: candidates } = await pool.query<CandidateRow>(
      base + where + group + limit,
      params,
    );
    console.log(`Candidates: ${candidates.length}`);

    // ---- Re-extract + plan.
    const decisions: RepairDecision[] = [];
    const counts = { extracted: 0, geminiFailed: 0, quotaExhausted: 0 };
    let aborted = false;
    let hardCapReason: HardCapReason | null = null;

    await runPool(candidates, options.concurrency, async (row) => {
      if (aborted) return;
      let meta: ExtractedMetadata;
      try {
        meta = await extractStreamMetadata(
          { title: row.title, description: row.description ?? '', durationMin: row.duration_min },
          row.host_id,
          roster,
          { apiKey: geminiApiKey, model, budget },
        );
      } catch (error) {
        if (error instanceof GeminiCallBudgetExceededError) {
          // Not a Gemini failure: this row just ran out of requests. Stop taking rows.
          if (!aborted) {
            aborted = true;
            console.error(
              `\n[stop] --max-calls ${error.limit}: the Gemini request limit is reached. ` +
                'Planning stops here; the audit file covers the rows finished so far.',
            );
          }
          return;
        }
        counts.geminiFailed += 1;
        if (
          error instanceof HttpError &&
          error.status === 429 &&
          error.retryAfterMs === undefined
        ) {
          counts.quotaExhausted += 1;
          // First diagnosis wins — a later `unknown` must not overwrite a specific one.
          hardCapReason ??= hardCapReasonOf(error);
          if (counts.quotaExhausted >= QUOTA_ABORT_THRESHOLD && !aborted) {
            aborted = true;
            console.error(
              `\n[abort] ${counts.quotaExhausted} hard-cap Gemini 429s — ` +
                `${describeHardCap(hardCapReason ?? 'unknown')}. ` +
                'Planning stops here; the audit file covers the rows processed so far.',
            );
          }
        }
        console.warn(`  ! skip ${row.id}: extraction failed — ${message(error)}`);
        return;
      }
      counts.extracted += 1;
      // Same trust-boundary normalization the ingest webhook applies.
      const extracted = normalizeTags(meta.tags, row.participant_ids);
      decisions.push(
        planTagRepair(
          { id: row.id, title: row.title, tags: row.tags, rawTags: row.raw_tags },
          extracted,
        ),
      );
    });

    // ---- Audit file: ALWAYS written (plan + reversal data), like repair-collab.
    const summary = summarizeRepairPlan(decisions);
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const planPath = `tag-repair-plan.${stamp}.json`;
    writeFileSync(planPath, JSON.stringify({ summary, decisions }, null, 2));

    const notFinished = candidates.length - counts.extracted - counts.geminiFailed;
    console.log(
      `\nExtracted ${counts.extracted}/${candidates.length} ` +
        `(geminiFailed=${counts.geminiFailed}, quotaExhausted=${counts.quotaExhausted}, ` +
        `notFinished=${notFinished}` +
        `${budget ? `, geminiRequests=${budget.used}/${budget.limit}` : ''}).`,
    );
    if (counts.quotaExhausted > 0) {
      console.log(`  Hard cap: ${describeHardCap(hardCapReason ?? 'unknown')}.`);
    }
    console.log(`Plan: ${JSON.stringify(summary.byChange)}`);
    console.log(`  → apply ${summary.applied}, keep ${summary.kept}. Full plan: ${planPath}`);

    const toApply = decisions.filter(
      (d): d is RepairDecision & { after: string[] } =>
        d.action === 'apply' && d.after !== undefined,
    );
    for (const d of toApply.slice(0, 25)) {
      console.log(
        `  [${d.change}] ${d.id} "${d.title}"\n    ${JSON.stringify(d.before.tags)} → ${JSON.stringify(d.after)}`,
      );
    }
    if (toApply.length > 25) console.log(`  …and ${toApply.length - 25} more (see ${planPath}).`);

    if (toApply.length === 0) {
      console.log('Nothing to repair.');
      return;
    }
    if (!options.apply) {
      console.log('[dry run] nothing written. Review the plan, then re-run with --apply.');
      return;
    }

    // ---- Apply: tags AND raw_tags in one transaction (see PERMANENCE above).
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      for (const d of toApply) {
        await client.query('UPDATE streams SET tags = $2, raw_tags = $2 WHERE id = $1', [
          d.id,
          d.after,
        ]);
      }
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
    console.log(
      `Applied ${toApply.length} repair(s). ` +
        'Next: run normalize-tags (rebuild aliases/series on the corrected base), then refresh-analytics.',
    );
  } finally {
    await pool.end();
  }
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error('Tag repair failed:', message(error));
    process.exit(1);
  });

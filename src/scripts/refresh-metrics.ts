/**
 * YouTube metrics sweep — latest snapshot (Phase 1) + delta-on-change history (Phase 2).
 *
 * Refreshes the latest engagement counts (views / likes / comments) for every
 * stream into `video_stats`, and appends a `video_stats_history` row only when a
 * count actually changed. Implements `docs/YOUTUBE_ANALYTICS_SPEC.md` §5.1 / §4.2
 * and obeys `docs/YOUTUBE_API_RULES.md`:
 *
 *   1. SELECT id FROM streams            — every id is already in the DB; no
 *                                          discovery call is ever needed.
 *   2. chunk(ids, 50)                    — 50 ids per `videos.list` call.
 *   3. fetchVideoStats(batch, key)       — `videos.list?part=statistics` (1 unit).
 *   4. read existing video_stats, diff   — compare the fetched counts against the
 *                                          latest persisted snapshot (delta-on-change).
 *   5. tx: append video_stats_history    — one row per *changed/new* video only,
 *      then UPSERT video_stats             keeping the append-only table bounded.
 *
 * `search.list` is never used (100 units, banned). A full sweep of N videos still
 * costs `ceil(N / 50)` units — the history append adds DB I/O only, **no extra API
 * calls**. With ~83.5k streams that is ~1,671 units/sweep (~6.7k/day at the 6-hourly
 * cadence), under the 10,000/day ceiling.
 *
 * Like `src/scripts/seed-historical.ts`, this is a standalone Node script: it
 * builds its own node-postgres Drizzle client from `POSTGRES_URL` rather than
 * importing the `server-only` `@/db/client`, so it runs under tsx in CI. It reuses
 * the shared YouTube client + retry helper (no second client).
 *
 * Usage:   npx tsx src/scripts/refresh-metrics.ts
 * Env:     YOUTUBE_API_KEY, POSTGRES_URL  (loaded from .env.local for local runs;
 *          provided directly by the GitHub Actions job in CI). Optional threshold
 *          overrides: MAX_QUOTA_EXHAUSTED, MAX_DB_FAILED, MAX_HTTP_FAILED. Set
 *          MAX_BATCHES=N to cap a run to the first N batches (a local smoke test
 *          that spends only N quota units); unset ⇒ full sweep (the prod/CI default).
 */
import { config } from 'dotenv';
import { inArray, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';

import { schema, streams, videoStats, videoStatsHistory } from '@/db/schema';
import { HttpError } from '@/ingestion/retry';
import { fetchVideoStats, type VideoStats } from '@/ingestion/youtube';

import { statsChanged } from './_metrics-delta';

// Default to .env.local; set ENV_FILE=.env.production to target another DB.
config({ path: process.env.ENV_FILE ?? '.env.local' });

/** YouTube `videos.list` accepts at most 50 ids per call. */
const BATCH_SIZE = 50;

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
 * Optional cap on how many batches a single run processes (`MAX_BATCHES`). Unset or
 * non-positive ⇒ `0` = no cap (full sweep — the prod/CI default). A small cap lets a
 * local run smoke-test the sweep against a handful of videos without spending the
 * full `ceil(N / 50)` quota; paired with the deterministic `ORDER BY id` below, two
 * capped runs hit the *identical* slice, which is what makes a delta-on-change check
 * repeatable (run #2 sees the exact rows run #1 just wrote).
 */
function batchLimit(): number {
  const parsed = Number.parseInt(process.env.MAX_BATCHES ?? '', 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : 0;
}

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/**
 * A hard YouTube quota / rate stop — daily quota exhausted (403 `quotaExceeded`)
 * or a hard-cap 429. The shared retry helper already fails fast on these (they are
 * non-retryable), so when one surfaces here it means "stop hitting the API today",
 * not "retry": we abort the rest of the sweep rather than hammer a doomed quota.
 */
function isQuotaError(error: unknown): boolean {
  if (!(error instanceof HttpError)) return false;
  if (error.status === 429) return true;
  return error.status === 403 && /quota|rateLimit/i.test(error.message);
}

interface Counts {
  /** API batches attempted. */
  batches: number;
  /** Stats rows returned by the API across all batches. */
  fetched: number;
  /** Rows written (UPSERTed) into `video_stats`. */
  upserted: number;
  /** Requested ids that were absent from the response (deleted/private videos). */
  missing: number;
  /** Hard quota/rate stops (403 quotaExceeded / hard-cap 429) — aborts the sweep. */
  quotaExhausted: number;
  /** Batches whose API call failed for a non-quota reason (skipped, sweep continues). */
  httpFailed: number;
  /** Batches whose UPSERT rejected — the DB should never reject a valid snapshot. */
  dbFailed: number;
  /** Rows appended to `video_stats_history` — only new/changed videos (delta-on-change). */
  historyInserted: number;
}

type Db = ReturnType<typeof drizzle<typeof schema>>;

/**
 * Persist one batch: append `video_stats_history` rows for the new/changed videos,
 * then UPSERT the latest snapshot into `video_stats` — both in one transaction so
 * the latest table and its history never diverge. Returns the number of history
 * rows appended. Stamps a single `fetchedAt` so the snapshot's `fetched_at` and its
 * history `captured_at` agree on "as of when".
 */
async function persistBatch(db: Db, stats: VideoStats[]): Promise<number> {
  const fetchedAt = new Date();

  // Read the latest snapshot for these ids BEFORE the UPSERT overwrites it, so the
  // delta is computed against what is currently persisted. Only the fetched ids are
  // queried (deleted/private videos were already dropped upstream). This runs just
  // before the write rather than inside the transaction: the sweep is the sole,
  // sequential writer, and any hypothetical overlap is harmless (a duplicate history
  // row would carry a distinct `captured_at`, and the UPSERT stays idempotent).
  const existing = await db
    .select({
      viewCount: videoStats.viewCount,
      likeCount: videoStats.likeCount,
      commentCount: videoStats.commentCount,
      videoId: videoStats.videoId,
    })
    .from(videoStats)
    .where(
      inArray(
        videoStats.videoId,
        stats.map((s) => s.id),
      ),
    );
  const latestById = new Map(existing.map((row) => [row.videoId, row]));

  // Delta-on-change: append history only where a count differs from the latest
  // snapshot (or the video has none yet). Null-safe — see `statsChanged`.
  const changed = stats.filter((s) => statsChanged(latestById.get(s.id), s));

  await db.transaction(async (tx) => {
    if (changed.length > 0) {
      await tx
        .insert(videoStatsHistory)
        .values(
          changed.map((s) => ({
            videoId: s.id,
            capturedAt: fetchedAt,
            viewCount: s.viewCount,
            likeCount: s.likeCount,
            commentCount: s.commentCount,
          })),
        )
        // A duplicate (video_id, captured_at) can only arise from an exact re-run
        // within the same instant — make it a no-op rather than a hard error.
        .onConflictDoNothing();
    }

    await tx
      .insert(videoStats)
      .values(
        stats.map((s) => ({
          videoId: s.id,
          viewCount: s.viewCount,
          likeCount: s.likeCount,
          commentCount: s.commentCount,
          fetchedAt,
        })),
      )
      .onConflictDoUpdate({
        target: videoStats.videoId,
        // `excluded` is the row we just tried to insert — overwrite the snapshot
        // in place so a re-run/overlap is idempotent. Counts pass through verbatim,
        // including NULL when a count is hidden (never coerced to 0).
        set: {
          viewCount: sql`excluded.view_count`,
          likeCount: sql`excluded.like_count`,
          commentCount: sql`excluded.comment_count`,
          fetchedAt: sql`excluded.fetched_at`,
        },
      });
  });

  return changed.length;
}

async function main(): Promise<void> {
  const apiKey = requireEnv('YOUTUBE_API_KEY');
  const connectionString = requireEnv('POSTGRES_URL');

  const maxQuotaExhausted = threshold('MAX_QUOTA_EXHAUSTED', 1);
  const maxDbFailed = threshold('MAX_DB_FAILED', 1);
  const maxHttpFailed = threshold('MAX_HTTP_FAILED', 5);

  const pool = new Pool({ connectionString, max: 5 });
  const db = drizzle(pool, { schema });

  const counts: Counts = {
    batches: 0,
    fetched: 0,
    upserted: 0,
    missing: 0,
    quotaExhausted: 0,
    httpFailed: 0,
    dbFailed: 0,
    historyInserted: 0,
  };

  try {
    // `ORDER BY id` makes the (optionally capped) batch order deterministic across
    // runs — essential for `MAX_BATCHES` smoke tests and harmless for a full sweep.
    const ids = (await db.select({ id: streams.id }).from(streams).orderBy(streams.id)).map(
      (r) => r.id,
    );
    if (ids.length === 0) {
      console.log('No streams in the DB — nothing to refresh.');
      return;
    }

    const allBatches = chunk(ids, BATCH_SIZE);
    const limit = batchLimit();
    const batches = limit > 0 ? allBatches.slice(0, limit) : allBatches;
    console.log(
      `Refreshing metrics for ${ids.length} stream(s) in ${batches.length} batch(es) ` +
        `(≤${BATCH_SIZE} ids/call, ${batches.length} quota unit(s))` +
        (limit > 0 ? ` — MAX_BATCHES=${limit} cap active, partial sweep` : '') +
        '.',
    );

    for (const batch of batches) {
      counts.batches += 1;

      let stats: VideoStats[];
      try {
        stats = await fetchVideoStats(batch, apiKey);
      } catch (error) {
        // A hard quota/rate stop means the day's quota is gone — abort the sweep
        // immediately instead of burning the remaining batches against it.
        if (isQuotaError(error)) {
          counts.quotaExhausted += 1;
          console.error(
            `[abort] hard quota/rate stop on a batch of ${batch.length} — ${message(error)}. ` +
              'Stopping; the UPSERT is idempotent so the next run resumes cleanly.',
          );
          break;
        }
        counts.httpFailed += 1;
        console.warn(`! videos.list failed for a batch of ${batch.length} — ${message(error)}`);
        continue;
      }

      // Reconcile by id: ids absent from the response are deleted/private videos.
      counts.fetched += stats.length;
      counts.missing += batch.length - stats.length;
      if (stats.length === 0) continue;

      try {
        counts.historyInserted += await persistBatch(db, stats);
        counts.upserted += stats.length;
      } catch (error) {
        counts.dbFailed += 1;
        console.warn(`! persist failed for a batch of ${stats.length} — ${message(error)}`);
      }
    }
  } finally {
    await pool.end();
  }

  console.log(
    `\nDone. batches=${counts.batches} fetched=${counts.fetched} upserted=${counts.upserted} ` +
      `historyInserted=${counts.historyInserted} missing=${counts.missing} ` +
      `quotaExhausted=${counts.quotaExhausted} httpFailed=${counts.httpFailed} ` +
      `dbFailed=${counts.dbFailed}`,
  );

  // Fail the job (and so notify) on any threshold breach — mirrors incremental-ingest.yml.
  const breaches: string[] = [];
  if (counts.quotaExhausted >= maxQuotaExhausted) {
    breaches.push(`quotaExhausted=${counts.quotaExhausted} (≥ ${maxQuotaExhausted})`);
  }
  if (counts.dbFailed >= maxDbFailed) {
    breaches.push(`dbFailed=${counts.dbFailed} (≥ ${maxDbFailed})`);
  }
  if (counts.httpFailed >= maxHttpFailed) {
    breaches.push(`httpFailed=${counts.httpFailed} (≥ ${maxHttpFailed})`);
  }
  if (breaches.length > 0) {
    throw new Error(`Threshold breach: ${breaches.join('; ')}`);
  }
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error('Metrics refresh failed:', message(error));
    process.exit(1);
  });

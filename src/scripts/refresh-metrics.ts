/**
 * YouTube metrics sweep — latest snapshot (Phase 1) + delta-on-change history (Phase 2).
 *
 * Refreshes the latest engagement counts (views / likes / comments) for every
 * stream into `video_stats`, and appends a `video_stats_history` row only when a
 * count actually changed. Implements `docs/YOUTUBE_ANALYTICS_SPEC.md` §5.1 / §4.2
 * and obeys `docs/YOUTUBE_API_RULES.md`:
 *
 *   1. SELECT id FROM streams            — ordered by staleness (never-refreshed
 *      (oldest fetched_at first)           first, then oldest `fetched_at`); every id
 *                                          is already in the DB, so no discovery call
 *                                          is ever needed.
 *   2. chunk(ids, 50)                    — 50 ids per `videos.list` call.
 *   3. fetchVideoStats(batch, key)       — `videos.list?part=statistics` (1 unit),
 *      run with bounded concurrency        many batches in flight at once.
 *   4. read existing video_stats, diff   — compare the fetched counts against the
 *                                          latest persisted snapshot (delta-on-change).
 *   5. tx: append video_stats_history    — one row per *changed/new* video only,
 *      then UPSERT video_stats             keeping the append-only table bounded.
 *
 * `search.list` is never used (100 units, banned). A full sweep of N videos still
 * costs `ceil(N / 50)` units — concurrency and the history append add no extra API
 * calls. With ~90k streams that is ~1,806 units/sweep; at the 12-hourly cadence that
 * is ~3.6k units/day, well under the 10,000/day ceiling. Batches are processed with
 * bounded concurrency (`METRICS_CONCURRENCY`, default 8) so a full sweep finishes in
 * ~5 min instead of ~30 (it is network-RTT bound, not CPU bound), and ids are visited
 * oldest-first (by `fetched_at`) so a capped or quota-aborted run still advances toward
 * full coverage rather than re-processing the head of the roster forever.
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
 *          METRICS_CONCURRENCY=N sets how many batches run in parallel (default 8).
 */
import { config } from 'dotenv';
import { asc, eq, inArray, sql } from 'drizzle-orm';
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
 * full `ceil(N / 50)` quota. With the staleness ordering below, a capped run targets
 * the *stalest* videos first and the next run continues from where freshness left
 * off — so repeated capped runs march through the roster rather than repeating a slice.
 */
function batchLimit(): number {
  const parsed = Number.parseInt(process.env.MAX_BATCHES ?? '', 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : 0;
}

/**
 * How many batches to process concurrently (`METRICS_CONCURRENCY`, default 8). Each
 * batch is one `videos.list` call + persist, and the work is network-RTT bound, so
 * running several in flight cuts the wall-clock sweep roughly linearly — letting a
 * full sweep finish well inside the job timeout. Quota cost is unchanged (it is per
 * call, not per second). Batches partition the id space, so concurrent workers never
 * touch the same video row.
 */
function concurrencyLimit(): number {
  const parsed = Number.parseInt(process.env.METRICS_CONCURRENCY ?? '', 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : 8;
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
  // before the write rather than inside the transaction. Workers run concurrently but
  // each batch owns a disjoint slice of ids (the batches partition the id space), so no
  // two in-flight persists touch the same video row; any cross-run overlap is harmless
  // anyway (a duplicate history row would carry a distinct `captured_at`, and the
  // UPSERT stays idempotent).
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
  const concurrency = concurrencyLimit();

  // Size the pool to the worker count (+headroom): each concurrent batch holds a
  // connection for its read-before-write SELECT and its transaction. Neon's pooled
  // endpoint handles this fine.
  const pool = new Pool({ connectionString, max: concurrency + 2 });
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
    // Process by *staleness*: never-refreshed videos first (no `video_stats` row yet),
    // then oldest `fetched_at`. This guarantees forward progress — if a run is capped
    // (`MAX_BATCHES`) or quota-aborts, the most-overdue videos were refreshed first and
    // the next run picks up the rest, so the whole roster gets covered over time rather
    // than the head being re-processed forever. Tie-break by id for a stable order
    // within equal staleness. (Cross-run order now intentionally shifts as `fetched_at`
    // advances, so two capped runs no longer hit an identical slice.)
    const ids = (
      await db
        .select({ id: streams.id })
        .from(streams)
        .leftJoin(videoStats, eq(videoStats.videoId, streams.id))
        .orderBy(sql`${videoStats.fetchedAt} asc nulls first`, asc(streams.id))
    ).map((r) => r.id);
    if (ids.length === 0) {
      console.log('No streams in the DB — nothing to refresh.');
      return;
    }

    const allBatches = chunk(ids, BATCH_SIZE);
    const limit = batchLimit();
    const batches = limit > 0 ? allBatches.slice(0, limit) : allBatches;
    console.log(
      `Refreshing metrics for ${ids.length} stream(s) in ${batches.length} batch(es) ` +
        `(≤${BATCH_SIZE} ids/call, ${batches.length} quota unit(s), ${concurrency}-way concurrent)` +
        (limit > 0 ? ` — MAX_BATCHES=${limit} cap active, partial sweep` : '') +
        '.',
    );

    // Bounded-concurrency worker pool. Workers pull batches off a shared cursor until
    // it drains (or a hard quota stop aborts the sweep). Count mutations are safe: JS
    // is single-threaded, so each worker's increments run to completion between awaits
    // without interleaving, and claiming a batch (`cursor += 1`) has no await between
    // the read and the bump. Staleness ordering means the stalest batches are claimed
    // first, so a partial run refreshes the most-overdue videos.
    let cursor = 0;
    let aborted = false;

    const worker = async (): Promise<void> => {
      while (!aborted) {
        const index = cursor;
        cursor += 1;
        if (index >= batches.length) return;
        const batch = batches[index];
        counts.batches += 1;

        let stats: VideoStats[];
        try {
          stats = await fetchVideoStats(batch, apiKey);
        } catch (error) {
          // A hard quota/rate stop means the day's quota is gone — abort the sweep:
          // set the shared flag so no worker claims another batch. In-flight batches
          // finish; the UPSERT is idempotent so the next run resumes cleanly.
          if (isQuotaError(error)) {
            counts.quotaExhausted += 1;
            aborted = true;
            console.error(
              `[abort] hard quota/rate stop on a batch of ${batch.length} — ${message(error)}. ` +
                'Stopping; the UPSERT is idempotent so the next run resumes cleanly.',
            );
            return;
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
    };

    await Promise.all(
      Array.from({ length: Math.min(concurrency, batches.length) }, () => worker()),
    );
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

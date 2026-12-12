/**
 * YouTube metrics sweep — latest snapshot (Phase 1) + delta-on-change history (Phase 2).
 *
 * Two passes, both obeying `docs/YOUTUBE_API_RULES.md`:
 *
 *   - **Channel pass** (issue #125, epic #122): `channels.list?part=statistics` over
 *     every roster channel id (`talents.youtube_channel_id`) — 1 quota unit per ≤50
 *     channels — appending a `channel_stats_history` row delta-on-change. Runs FIRST
 *     because it is the cheap, foundational pass (~50 channels ⇒ 1 unit): doing it
 *     before the large per-video pass guarantees its single unit lands even if the
 *     video pass later exhausts the daily quota.
 *   - **Video pass** (the original workhorse): the per-video sweep described below.
 *
 * The per-video pass refreshes the latest engagement counts (views / likes / comments)
 * for every stream into `video_stats`, and appends a `video_stats_history` row only
 * when a count actually changed. Implements `docs/YOUTUBE_ANALYTICS_SPEC.md` §5.1 / §4.2:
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
 * At the end of every run it records the run in the sweep log (`_sweep-log.ts`, #412/#415):
 * whether it reached every video, and the talents whose videos it could not read. The nightly
 * growth rollup counts a day as measured for a talent only from that record.
 *
 * Usage:   npx tsx src/scripts/refresh-metrics.ts
 * Env:     YOUTUBE_API_KEY, POSTGRES_URL  (loaded from .env.local for local runs;
 *          provided directly by the scheduled job: on AWS since 2026-12-02, from
 *          SSM via scripts/jobs/with-secrets.sh). Optional threshold
 *          overrides: MAX_QUOTA_EXHAUSTED, MAX_DB_FAILED, MAX_HTTP_FAILED. Set
 *          MAX_BATCHES=N to cap a run to the first N batches (a local smoke test
 *          that spends only N quota units); unset ⇒ full sweep (the prod/CI default).
 *          METRICS_CONCURRENCY=N sets how many batches run in parallel (default 8).
 */
import { config } from 'dotenv';
import { asc, desc, eq, inArray, isNotNull, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';

import {
  analyticsSnapshots,
  channelStatsHistory,
  schema,
  streams,
  talents,
  videoStats,
  videoStatsHistory,
} from '@/db/schema';
import {
  type ChannelStats,
  fetchChannelStats,
  fetchVideoStats,
  type VideoStats,
} from '@/ingestion/youtube';

import { channelStatsChanged } from './_channel-metrics-delta';
import { statsChanged } from './_metrics-delta';
import { runBatches } from './_metrics-sweep';
import {
  appendSweepRun,
  METRICS_SWEEPS_KEY,
  parseSweepRuns,
  type SweepRun,
  type SweepVideo,
  unmeasuredHostsOf,
} from './_sweep-log';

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

/** Per-channel-pass aggregate counts, folded into the run-wide summary + breach check. */
interface ChannelSweepCounts {
  /** API batches attempted (≤50 channels each). */
  batches: number;
  /** Channel stat rows returned by the API across all batches. */
  fetched: number;
  /** Requested ids absent from the response (channels that no longer resolve). */
  missing: number;
  /** Rows appended to `channel_stats_history` — only new/changed channels (delta-on-change). */
  historyInserted: number;
  /** Hard quota/rate stops (403 quotaExceeded / hard-cap 429) — aborts the channel pass. */
  quotaExhausted: number;
  /** Batches whose API call failed for a non-quota reason (skipped, pass continues). */
  httpFailed: number;
  /** Batches whose INSERT rejected — the DB should never reject a valid history row. */
  dbFailed: number;
}

/** A zeroed channel-pass counter (also the value used when the pass is skipped). */
function emptyChannelCounts(): ChannelSweepCounts {
  return {
    batches: 0,
    fetched: 0,
    missing: 0,
    historyInserted: 0,
    quotaExhausted: 0,
    httpFailed: 0,
    dbFailed: 0,
  };
}

/**
 * Persist one channel batch (delta-on-change): read each channel's most-recent
 * `channel_stats_history` row, then append a new row only for channels whose counts
 * changed (or that have no row yet). Unlike the per-video path there is **no** separate
 * latest-snapshot table to UPSERT — the history table *is* the source of "latest",
 * read via `selectDistinctOn` over the newest-first scan the composite PK already
 * backs. Stamps a single `capturedAt` per batch. Returns the rows appended.
 */
async function persistChannelBatch(db: Db, stats: ChannelStats[]): Promise<number> {
  const capturedAt = new Date();

  // The most-recent persisted row per channel (DISTINCT ON keeps the first row per
  // channel_id under the channel_id, captured_at DESC order — i.e. the newest), so the
  // delta is computed against what is currently stored. Only the fetched ids are queried.
  const latest = await db
    .selectDistinctOn([channelStatsHistory.channelId], {
      channelId: channelStatsHistory.channelId,
      viewCount: channelStatsHistory.viewCount,
      subscriberCount: channelStatsHistory.subscriberCount,
      videoCount: channelStatsHistory.videoCount,
    })
    .from(channelStatsHistory)
    .where(
      inArray(
        channelStatsHistory.channelId,
        stats.map((s) => s.id),
      ),
    )
    .orderBy(channelStatsHistory.channelId, desc(channelStatsHistory.capturedAt));
  const latestById = new Map(latest.map((row) => [row.channelId, row]));

  // Delta-on-change: append only where a count differs from the channel's latest row
  // (or it has none yet). Null-safe — see `channelStatsChanged`.
  const changed = stats.filter((s) => channelStatsChanged(latestById.get(s.id), s));
  if (changed.length === 0) return 0;

  await db
    .insert(channelStatsHistory)
    .values(
      changed.map((s) => ({
        channelId: s.id,
        capturedAt,
        viewCount: s.viewCount,
        subscriberCount: s.subscriberCount,
        videoCount: s.videoCount,
      })),
    )
    // A duplicate (channel_id, captured_at) can only arise from an exact re-run within
    // the same instant — make it a no-op rather than a hard error.
    .onConflictDoNothing();

  return changed.length;
}

/**
 * Channel-level metrics pass (issue #125): sweep every roster channel id through
 * `channels.list?part=statistics` (1 quota unit per ≤50 channels) and append a
 * `channel_stats_history` row only when a count changed (delta-on-change). Runs
 * sequentially — at roster scale (~50 channels) this is a single batch, so the
 * per-batch concurrency the video pass needs would buy nothing.
 *
 * Errors are categorised exactly like the video pass: a hard quota/rate stop aborts
 * the (tiny) pass; a transient HTTP failure skips the batch and the pass continues;
 * a DB rejection is counted. The aggregated counts fold into the run-wide threshold
 * breach so a channel-pass failure fails the job too (fail visibly — API_RULES §6).
 */
async function sweepChannels(
  db: Db,
  apiKey: string,
  stop: AbortController,
): Promise<ChannelSweepCounts> {
  const counts = emptyChannelCounts();

  // Channel ids live on the roster, not on streams: `streams.host_id` is a talent
  // handle, while the YouTube channel id (`UC…`) is `talents.youtube_channel_id`
  // (unique, nullable — the roster is filled in incrementally). Sweep every non-null
  // one; the UNIQUE constraint already guarantees each appears once.
  const channelIds = (
    await db
      .select({ id: talents.youtubeChannelId })
      .from(talents)
      .where(isNotNull(talents.youtubeChannelId))
      .orderBy(talents.youtubeChannelId)
  )
    .map((r) => r.id)
    .filter((id): id is string => id !== null);

  if (channelIds.length === 0) {
    console.log('No roster channel ids set — skipping channel sweep.');
    return counts;
  }

  const batches = chunk(channelIds, BATCH_SIZE);
  console.log(
    `Sweeping ${channelIds.length} channel(s) in ${batches.length} batch(es) ` +
      `(channels.list?part=statistics, ≤${BATCH_SIZE} ids/call, ${batches.length} quota unit(s)).`,
  );

  // One at a time. A hard quota/rate stop aborts `stop`, which also keeps the video
  // pass from starting (#326).
  await runBatches<string[], ChannelStats[]>({
    batches,
    concurrency: 1,
    stop,
    fetchBatch: (batch, stopRetrying) => fetchChannelStats(batch, apiKey, { stopRetrying }),
    onResult: async (batch, stats) => {
      // Reconcile by id: ids absent from the response are channels that no longer resolve.
      counts.fetched += stats.length;
      counts.missing += batch.length - stats.length;
      if (stats.length === 0) return;
      try {
        counts.historyInserted += await persistChannelBatch(db, stats);
      } catch (error) {
        counts.dbFailed += 1;
        console.warn(`! channel persist failed for a batch of ${stats.length} — ${message(error)}`);
      }
    },
    counts,
    label: 'channels.list',
    size: (batch) => batch.length,
  });

  return counts;
}

/**
 * Add this run to the sweep log (#412, #415), one `analytics_snapshots` row. Read and written in
 * one transaction with the row locked, so two runs that end together both keep their record. The
 * row is created empty first when it is missing, so there is always a row to lock.
 */
async function recordSweepRun(db: Db, run: SweepRun): Promise<void> {
  await db.transaction(async (tx) => {
    await tx
      .insert(analyticsSnapshots)
      .values({ key: METRICS_SWEEPS_KEY, payload: { metric: 'metrics_sweeps', runs: [] } })
      .onConflictDoNothing();
    const [row] = await tx
      .select({ payload: analyticsSnapshots.payload })
      .from(analyticsSnapshots)
      .where(eq(analyticsSnapshots.key, METRICS_SWEEPS_KEY))
      .for('update');
    const stored = (row?.payload as { runs?: unknown } | undefined)?.runs;
    const kept = parseSweepRuns(row?.payload).length;
    if (Array.isArray(stored) && stored.length !== kept) {
      // Not expected: only this script writes the row. Say so rather than drop runs quietly.
      console.warn(`! sweep log: ${stored.length - kept} malformed run(s) dropped`);
    }
    const payload = appendSweepRun(row?.payload, run, new Date(run.finishedAt));
    await tx
      .insert(analyticsSnapshots)
      .values({ key: METRICS_SWEEPS_KEY, payload: { ...payload } })
      .onConflictDoUpdate({
        target: analyticsSnapshots.key,
        set: { payload: sql`excluded.payload`, computedAt: sql`now()` },
      });
  });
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
  // Channel-pass counts, populated below and folded into the run-wide summary + breach.
  let channelCounts = emptyChannelCounts();
  // For the sweep log (#412, #415).
  const startedAt = new Date();
  /** Logged at the end; failing to log counts as a DB failure, so the job fails visibly. */
  let logFailed = false;

  try {
    // Channel pass first (issue #125): one cheap `channels.list` unit per ≤50 channels.
    // Running it before the large per-video sweep guarantees the channel history row
    // lands even on a day the video sweep later exhausts the daily quota.
    // Shared by both passes: a hard quota/rate stop in either ends the whole run (#326).
    const stop = new AbortController();
    channelCounts = await sweepChannels(db, apiKey, stop);
    if (stop.signal.aborted) {
      console.error('[abort] the channel pass hit a quota/rate stop — skipping the video pass.');
    }

    // Process by *staleness*: never-refreshed videos first (no `video_stats` row yet),
    // then oldest `fetched_at`. This guarantees forward progress — if a run is capped
    // (`MAX_BATCHES`) or quota-aborts, the most-overdue videos were refreshed first and
    // the next run picks up the rest, so the whole roster gets covered over time rather
    // than the head being re-processed forever. Tie-break by id for a stable order
    // within equal staleness. (Cross-run order now intentionally shifts as `fetched_at`
    // advances, so two capped runs no longer hit an identical slice.)
    const videos: SweepVideo[] = await db
      .select({ id: streams.id, hostId: streams.hostId })
      .from(streams)
      .leftJoin(videoStats, eq(videoStats.videoId, streams.id))
      .orderBy(sql`${videoStats.fetchedAt} asc nulls first`, asc(streams.id));
    const ids = videos.map((v) => v.id);
    // Ids whose batch was answered and saved, and ids that came back (#412, #415).
    const settled = new Set<string>();
    const read = new Set<string>();
    // No early return on an empty roster: the channel pass above may still have done
    // work, and an empty id list makes the video pass below a natural no-op (zero
    // batches ⇒ zero workers), so the run still reports + breach-checks both passes.
    const allBatches = chunk(ids, BATCH_SIZE);
    const limit = batchLimit();
    const batches = limit > 0 ? allBatches.slice(0, limit) : allBatches;
    console.log(
      `Refreshing metrics for ${ids.length} stream(s) in ${batches.length} batch(es) ` +
        `(≤${BATCH_SIZE} ids/call, ${batches.length} quota unit(s), ${concurrency}-way concurrent)` +
        (limit > 0 ? ` — MAX_BATCHES=${limit} cap active, partial sweep` : '') +
        '.',
    );

    // Bounded-concurrency worker pool (`runBatches`). Staleness ordering means the
    // stalest batches are claimed first, so a partial run refreshes the most-overdue
    // videos. A hard quota/rate stop aborts `stop`: no worker claims another batch or
    // sends another retry, even one waiting out a `Retry-After` (#326). Requests
    // already sent finish; the UPSERT is idempotent so the next run resumes cleanly.
    await runBatches<string[], VideoStats[]>({
      batches,
      concurrency,
      stop,
      fetchBatch: (batch, stopRetrying) => fetchVideoStats(batch, apiKey, { stopRetrying }),
      onResult: async (batch, stats) => {
        // Reconcile by id: ids absent from the response are deleted/private videos.
        counts.fetched += stats.length;
        counts.missing += batch.length - stats.length;
        const settle = () => {
          for (const id of batch) settled.add(id);
          for (const s of stats) read.add(s.id);
        };
        if (stats.length === 0) {
          settle();
          return;
        }
        try {
          counts.historyInserted += await persistBatch(db, stats);
          counts.upserted += stats.length;
          settle();
        } catch (error) {
          counts.dbFailed += 1;
          console.warn(`! persist failed for a batch of ${stats.length} — ${message(error)}`);
        }
      },
      counts,
      label: 'videos.list',
      size: (batch) => batch.length,
    });

    // Record the run (#412, #415). Complete only when it tried every video: no quota/rate stop
    // (in either pass) and no `MAX_BATCHES` cap. A run that was not complete measures no one.
    const complete = !stop.signal.aborted && batches.length === allBatches.length;
    const run: SweepRun = {
      startedAt: startedAt.toISOString(),
      finishedAt: new Date().toISOString(),
      complete,
      unmeasuredHosts: complete ? unmeasuredHostsOf(videos, settled, read) : [],
    };
    try {
      await recordSweepRun(db, run);
      console.log(
        `Sweep log: complete=${run.complete} unmeasuredHosts=${run.unmeasuredHosts.length}` +
          (run.unmeasuredHosts.length > 0 ? ` (${run.unmeasuredHosts.join(', ')})` : ''),
      );
    } catch (error) {
      logFailed = true;
      console.warn(`! sweep log write failed — ${message(error)}`);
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
  console.log(
    `Channels. batches=${channelCounts.batches} fetched=${channelCounts.fetched} ` +
      `historyInserted=${channelCounts.historyInserted} missing=${channelCounts.missing} ` +
      `quotaExhausted=${channelCounts.quotaExhausted} httpFailed=${channelCounts.httpFailed} ` +
      `dbFailed=${channelCounts.dbFailed}`,
  );

  // Fail the job (and so notify) on any threshold breach — mirrors incremental-ingest.yml.
  // Both passes share the same daily quota and alert budget, so the failure counters are
  // summed: a hard stop or DB rejection in *either* pass trips the same threshold.
  const quotaExhausted = counts.quotaExhausted + channelCounts.quotaExhausted;
  const dbFailed = counts.dbFailed + channelCounts.dbFailed + (logFailed ? 1 : 0);
  const httpFailed = counts.httpFailed + channelCounts.httpFailed;
  const breaches: string[] = [];
  if (quotaExhausted >= maxQuotaExhausted) {
    breaches.push(`quotaExhausted=${quotaExhausted} (≥ ${maxQuotaExhausted})`);
  }
  if (dbFailed >= maxDbFailed) {
    breaches.push(`dbFailed=${dbFailed} (≥ ${maxDbFailed})`);
  }
  if (httpFailed >= maxHttpFailed) {
    breaches.push(`httpFailed=${httpFailed} (≥ ${maxHttpFailed})`);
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

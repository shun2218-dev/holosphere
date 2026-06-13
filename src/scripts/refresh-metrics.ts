/**
 * Phase 1 — YouTube metrics snapshot sweep.
 *
 * Refreshes the latest engagement counts (views / likes / comments) for every
 * stream into `video_stats`. Implements `docs/YOUTUBE_ANALYTICS_SPEC.md` §5.1 and
 * obeys `docs/YOUTUBE_API_RULES.md`:
 *
 *   1. SELECT id FROM streams            — every id is already in the DB; no
 *                                          discovery call is ever needed.
 *   2. chunk(ids, 50)                    — 50 ids per `videos.list` call.
 *   3. fetchVideoStats(batch, key)       — `videos.list?part=statistics` (1 unit).
 *   4. UPSERT video_stats                — idempotent, keyed on `video_id`.
 *
 * `search.list` is never used (100 units, banned). A full sweep of N videos costs
 * `ceil(N / 50)` units — ~200 for 10k videos, ~800/day at the 6-hourly cadence,
 * well under the 10,000/day ceiling.
 *
 * Like `src/scripts/seed-historical.ts`, this is a standalone Node script: it
 * builds its own node-postgres Drizzle client from `POSTGRES_URL` rather than
 * importing the `server-only` `@/db/client`, so it runs under tsx in CI. It reuses
 * the shared YouTube client + retry helper (no second client).
 *
 * Usage:   npx tsx src/scripts/refresh-metrics.ts
 * Env:     YOUTUBE_API_KEY, POSTGRES_URL  (loaded from .env.local for local runs;
 *          provided directly by the GitHub Actions job in CI). Optional threshold
 *          overrides: MAX_QUOTA_EXHAUSTED, MAX_DB_FAILED, MAX_HTTP_FAILED.
 */
import { config } from 'dotenv';
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';

import { schema, streams, videoStats } from '@/db/schema';
import { HttpError } from '@/ingestion/retry';
import { fetchVideoStats, type VideoStats } from '@/ingestion/youtube';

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
}

type Db = ReturnType<typeof drizzle<typeof schema>>;

/** UPSERT one batch of stats into `video_stats`, stamping the fetch time on each row. */
async function upsertBatch(db: Db, stats: VideoStats[]): Promise<void> {
  const fetchedAt = new Date();
  await db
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
  };

  try {
    const ids = (await db.select({ id: streams.id }).from(streams)).map((r) => r.id);
    if (ids.length === 0) {
      console.log('No streams in the DB — nothing to refresh.');
      return;
    }

    const batches = chunk(ids, BATCH_SIZE);
    console.log(
      `Refreshing metrics for ${ids.length} stream(s) in ${batches.length} batch(es) ` +
        `(≤${BATCH_SIZE} ids/call, ${batches.length} quota unit(s)).`,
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
        await upsertBatch(db, stats);
        counts.upserted += stats.length;
      } catch (error) {
        counts.dbFailed += 1;
        console.warn(`! UPSERT failed for a batch of ${stats.length} — ${message(error)}`);
      }
    }
  } finally {
    await pool.end();
  }

  console.log(
    `\nDone. batches=${counts.batches} fetched=${counts.fetched} upserted=${counts.upserted} ` +
      `missing=${counts.missing} quotaExhausted=${counts.quotaExhausted} ` +
      `httpFailed=${counts.httpFailed} dbFailed=${counts.dbFailed}`,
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

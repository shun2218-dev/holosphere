/**
 * The worker pool and stop rules of the metrics sweep (`refresh-metrics.ts`), kept
 * apart from the database and the environment so they can be tested (#326).
 */
import { youtubeLimitOf } from '@/ingestion/youtube';

/**
 * A hard YouTube quota / rate stop — daily quota exhausted (403/429 `quotaExceeded`),
 * or a rate limit (429, 403 `rateLimitExceeded`). The client fails fast on a spent
 * quota, and retries a rate limit after its `Retry-After` (#326), so a rate limit
 * only surfaces here once those retries have run out or it asked for a wait over
 * 30 seconds. Either way it means "stop hitting the API", not "retry".
 *
 * The client decides this from the whole response body (`youtubeLimitOf`), never
 * from the message, which only quotes the start of the body.
 */
export function isQuotaError(error: unknown): boolean {
  return youtubeLimitOf(error) !== null;
}

/** The counts the fetch step of a pass keeps. */
export interface FetchCounts {
  /** API batches attempted. */
  batches: number;
  /** Hard quota/rate stops — each one aborts the run. */
  quotaExhausted: number;
  /** Batches whose API call failed for a non-quota reason. */
  httpFailed: number;
}

export interface RunBatchesOptions<B, R> {
  batches: B[];
  concurrency: number;
  /**
   * Shared by every pass of a run. Aborted on the first hard quota/rate stop, after
   * which no batch is claimed and no retry is sent. Already aborted (an earlier pass
   * found the quota spent): no batch is claimed at all.
   */
  stop: AbortController;
  /** Fetch one batch. Pass `stopRetrying` on to the YouTube client. */
  fetchBatch: (batch: B, stopRetrying: AbortSignal) => Promise<R>;
  /** Use a batch's result, such as saving it. Not called for a failed fetch. */
  onResult: (batch: B, result: R) => Promise<void>;
  counts: FetchCounts;
  /** Such as "videos.list", for log lines. */
  label: string;
  size: (batch: B) => number;
}

/**
 * Run `batches` with bounded concurrency. Workers pull batches off a shared cursor
 * until it drains or the run stops. Count mutations are safe: JS is single-threaded,
 * and claiming a batch (`cursor += 1`) has no await between the read and the bump.
 *
 * A request already sent when the run stops still finishes, and is counted like any
 * other: a non-quota failure is an `httpFailed` (the stop only prevents new requests).
 */
export async function runBatches<B, R>(options: RunBatchesOptions<B, R>): Promise<void> {
  const { batches, concurrency, stop, fetchBatch, onResult, counts, label, size } = options;
  let cursor = 0;

  const worker = async (): Promise<void> => {
    while (!stop.signal.aborted) {
      const index = cursor;
      cursor += 1;
      if (index >= batches.length) return;
      const batch = batches[index];
      counts.batches += 1;

      let result: R;
      try {
        result = await fetchBatch(batch, stop.signal);
      } catch (error) {
        const detail = error instanceof Error ? error.message : String(error);
        if (isQuotaError(error)) {
          counts.quotaExhausted += 1;
          stop.abort();
          console.error(
            `[abort] hard quota/rate stop on a ${label} batch of ${size(batch)} — ${detail}. ` +
              'Stopping; the writes are idempotent so the next run resumes cleanly.',
          );
          return;
        }
        counts.httpFailed += 1;
        console.warn(`! ${label} failed for a batch of ${size(batch)} — ${detail}`);
        continue; // the loop ends here if the run has stopped
      }
      await onResult(batch, result);
    }
  };

  await Promise.all(Array.from({ length: Math.min(concurrency, batches.length) }, () => worker()));
}

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { HttpError } from '@/ingestion/retry';
import { YouTubeApiError } from '@/ingestion/youtube';

import { type FetchCounts, isQuotaError, runBatches } from './_metrics-sweep';

const dailyQuota = () => new YouTubeApiError(403, 'Daily Limit Exceeded', false, 'daily-quota');
const serverError = () => new YouTubeApiError(500, 'HTTP 500', true);
const zero = (): FetchCounts => ({ batches: 0, quotaExhausted: 0, httpFailed: 0 });

function run(
  batches: number[],
  stop: AbortController,
  fetchBatch: (batch: number, stopRetrying: AbortSignal) => Promise<string>,
  concurrency = 1,
) {
  const counts = zero();
  const onResult = vi.fn(async () => {});
  const done = runBatches({
    batches,
    concurrency,
    stop,
    fetchBatch,
    onResult,
    counts,
    label: 'test',
    size: () => 1,
  });
  return { counts, onResult, done };
}

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('isQuotaError', () => {
  it('uses the kind of limit the client read from the whole body', () => {
    expect(isQuotaError(dailyQuota())).toBe(true);
    expect(isQuotaError(new YouTubeApiError(429, 'slow down', true, 'rate-limit'))).toBe(true);
    // Words in a message alone don't count.
    expect(isQuotaError(new YouTubeApiError(403, 'quotaExceeded', false))).toBe(false);
    expect(isQuotaError(new HttpError(429, 'quotaExceeded'))).toBe(false);
  });
});

describe('runBatches (#326)', () => {
  it('runs every batch and passes each result on', async () => {
    const { counts, onResult, done } = run(
      [1, 2, 3],
      new AbortController(),
      async (b) => `r${b}`,
      2,
    );
    await done;
    expect(counts).toEqual({ batches: 3, quotaExhausted: 0, httpFailed: 0 });
    expect(onResult).toHaveBeenCalledTimes(3);
  });

  it('stops on a quota error, and the next pass then claims no batch at all', async () => {
    const stop = new AbortController();
    // The channel pass: its only batch finds the quota spent.
    const channels = run([1], stop, async () => {
      throw dailyQuota();
    });
    await channels.done;
    expect(channels.counts).toEqual({ batches: 1, quotaExhausted: 1, httpFailed: 0 });
    expect(stop.signal.aborted).toBe(true);

    // The video pass shares the stop, so it sends nothing.
    const fetchVideos = vi.fn(async () => 'never');
    const videos = run([1, 2, 3], stop, fetchVideos, 8);
    await videos.done;
    expect(fetchVideos).not.toHaveBeenCalled();
    expect(videos.counts).toEqual(zero());
  });

  it('passes the stop on as stopRetrying', async () => {
    const stop = new AbortController();
    const fetchBatch = vi.fn(async () => 'ok');
    await run([1], stop, fetchBatch).done;
    expect(fetchBatch).toHaveBeenCalledWith(1, stop.signal);
  });

  it('still counts non-quota failures of requests already sent when the stop came', async () => {
    // Five workers' requests are on their way when the sixth finds the quota spent.
    // Five is MAX_HTTP_FAILED's default, so these must count for the job to fail.
    const stop = new AbortController();
    const failSent: Array<() => void> = [];
    const fetchBatch = vi.fn((batch: number) => {
      if (batch === 6) return Promise.reject(dailyQuota());
      return new Promise<string>((_, reject) => failSent.push(() => reject(serverError())));
    });

    const { counts, onResult, done } = run([1, 2, 3, 4, 5, 6, 7, 8], stop, fetchBatch, 6);
    await vi.waitFor(() => expect(stop.signal.aborted).toBe(true));
    for (const fail of failSent) fail();
    await done;

    expect(counts).toEqual({ batches: 6, quotaExhausted: 1, httpFailed: 5 });
    expect(fetchBatch).toHaveBeenCalledTimes(6); // batches 7 and 8 are never claimed
    expect(onResult).not.toHaveBeenCalled();
  });

  it('uses a response that arrives after the stop', async () => {
    const stop = new AbortController();
    let succeed: (value: string) => void = () => {};
    const fetchBatch = vi.fn((batch: number) =>
      batch === 1
        ? new Promise<string>((resolve) => (succeed = resolve))
        : Promise.reject(dailyQuota()),
    );

    const { counts, onResult, done } = run([1, 2, 3], stop, fetchBatch, 2);
    await vi.waitFor(() => expect(stop.signal.aborted).toBe(true));
    succeed('late');
    await done;

    expect(onResult).toHaveBeenCalledWith(1, 'late');
    expect(counts).toEqual({ batches: 2, quotaExhausted: 1, httpFailed: 0 });
  });
});

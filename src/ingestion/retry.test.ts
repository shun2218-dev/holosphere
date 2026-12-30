import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  classifyHardCap,
  describeHardCap,
  type HardCapReason,
  HttpError,
  hardCapReasonOf,
  isRetryableError,
  withRetry,
} from './retry';

/** The body Gemini actually returned when the prepay balance ran out (#276). */
const BILLING_BODY = JSON.stringify({
  error: {
    code: 429,
    message:
      'Your prepayment credits are depleted. Please go to AI Studio at https://ai.studio/projects to manage your project and billing.',
    status: 'RESOURCE_EXHAUSTED',
  },
});

/** A per-day quota body: the metric names the window, and retryDelay is hours. */
const DAILY_QUOTA_BODY = JSON.stringify({
  error: {
    code: 429,
    message: 'Quota exceeded for quota metric generate_requests_per_model_per_day',
    details: [{ '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: '25452s' }],
  },
});

/**
 * Gemini's *ordinary* quota 429. Its message tells you to "check your plan and
 * billing details" even though nothing is wrong with the balance — reading that
 * as a billing outage would send the operator to audit a healthy account instead
 * of waiting out a window that really does reopen.
 */
const FREE_TIER_DAILY_BODY = JSON.stringify({
  error: {
    code: 429,
    message:
      'You exceeded your current quota, please check your plan and billing details. For more information on this error, head to: https://ai.google.dev/gemini-api/docs/rate-limits.',
    status: 'RESOURCE_EXHAUSTED',
    details: [
      {
        '@type': 'type.googleapis.com/google.rpc.QuotaFailure',
        violations: [{ quotaId: 'GenerateRequestsPerDayPerProjectPerModel' }],
      },
      { '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: '25452s' },
    ],
  },
});

describe('isRetryableError', () => {
  it('retries a 429 only when it carries a server-advised delay (transient throttle)', () => {
    expect(isRetryableError(new HttpError(429, 'throttled', 30_000))).toBe(true);
    // No retry delay → treated as a hard cap (daily quota / billing), not retried.
    expect(isRetryableError(new HttpError(429, 'quota gone'))).toBe(false);
  });

  it('retries 5xx but not other 4xx', () => {
    expect(isRetryableError(new HttpError(503, 'down'))).toBe(true);
    expect(isRetryableError(new HttpError(400, 'bad'))).toBe(false);
    expect(isRetryableError(new HttpError(402, 'credits gone'))).toBe(false);
    expect(isRetryableError(new HttpError(403, 'quota'))).toBe(false);
    expect(isRetryableError(new HttpError(404, 'gone'))).toBe(false);
  });

  it('retries unknown/network errors', () => {
    expect(isRetryableError(new Error('socket hang up'))).toBe(true);
  });
});

describe('classifyHardCap', () => {
  it('reads a depleted prepay balance out of the body', () => {
    expect(classifyHardCap(BILLING_BODY)).toBe('billing-depleted');
  });

  it('reads a per-day quota out of the body', () => {
    expect(classifyHardCap(DAILY_QUOTA_BODY)).toBe('daily-quota');
  });

  it('does not read the boilerplate "check your billing details" as a billing outage', () => {
    // Every Gemini quota 429 says this; only the quota window is real news.
    expect(classifyHardCap(FREE_TIER_DAILY_BODY)).toBe('daily-quota');
  });

  it('stays neutral when the body says neither', () => {
    expect(classifyHardCap('{"error":{"code":429,"message":"Too Many Requests"}}')).toBe('unknown');
    expect(classifyHardCap('')).toBe('unknown');
  });

  it('prefers billing over the per-day wording when a body carries both', () => {
    // A depleted balance is the actionable half: waiting out a "per-day" window
    // that is really a billing outage is the exact failure mode this fixes.
    expect(
      classifyHardCap('{"message":"per_day limit; your prepayment credits are depleted"}'),
    ).toBe('billing-depleted');
  });
});

describe('hardCapReasonOf', () => {
  it('returns the attached reason for a hard-cap 429', () => {
    expect(hardCapReasonOf(new HttpError(429, 'gone', undefined, 'billing-depleted'))).toBe(
      'billing-depleted',
    );
  });

  it('falls back to classifying the message when no reason was attached', () => {
    // Throw sites that predate the classification (or live in another client)
    // still report usefully: the message embeds the start of the body.
    expect(hardCapReasonOf(new HttpError(429, `Gemini HTTP 429 — ${BILLING_BODY}`))).toBe(
      'billing-depleted',
    );
  });

  it('is always the billing for a 402, whatever its body says (#645)', () => {
    expect(hardCapReasonOf(new HttpError(402, `Gemini HTTP 402 — ${BILLING_BODY}`))).toBe(
      'billing-depleted',
    );
    expect(hardCapReasonOf(new HttpError(402, 'Gemini HTTP 402'))).toBe('billing-depleted');
  });

  it('is null for a transient throttle and for other statuses', () => {
    expect(hardCapReasonOf(new HttpError(429, 'slow down', 30_000))).toBeNull();
    expect(hardCapReasonOf(new HttpError(503, 'down'))).toBeNull();
    expect(hardCapReasonOf(new Error('socket hang up'))).toBeNull();
  });
});

describe('describeHardCap', () => {
  const reasons: HardCapReason[] = ['billing-depleted', 'daily-quota', 'unknown'];

  it('describes every reason', () => {
    for (const reason of reasons) expect(describeHardCap(reason)).toMatch(/\S/);
  });

  it('only promises a midnight reset for the reason that actually resets', () => {
    expect(describeHardCap('daily-quota')).toMatch(/resets at midnight/i);
    // The bug this fixes: telling the operator to wait out a billing outage.
    expect(describeHardCap('billing-depleted')).toMatch(/does NOT reset/);
    expect(describeHardCap('billing-depleted')).toMatch(/billing/i);
    expect(describeHardCap('unknown')).not.toMatch(/resets at midnight/i);
  });
});

describe('withRetry', () => {
  const opts = { baseMs: 0, retries: 3 };

  it('returns immediately on success', async () => {
    const fn = vi.fn(async () => 'ok');
    expect(await withRetry(fn, opts)).toBe('ok');
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('retries transient failures then succeeds', async () => {
    let calls = 0;
    const fn = vi.fn(async () => {
      calls += 1;
      if (calls < 3) throw new HttpError(503, 'down');
      return 'recovered';
    });
    expect(await withRetry(fn, opts)).toBe('recovered');
    expect(fn).toHaveBeenCalledTimes(3);
  });

  it('gives up after retries + 1 attempts', async () => {
    const fn = vi.fn(async () => {
      throw new HttpError(500, 'boom');
    });
    await expect(withRetry(fn, opts)).rejects.toThrow('boom');
    expect(fn).toHaveBeenCalledTimes(4); // 1 initial + 3 retries
  });

  it('does not retry a non-retryable error', async () => {
    const fn = vi.fn(async () => {
      throw new HttpError(400, 'permanent');
    });
    await expect(withRetry(fn, opts)).rejects.toThrow('permanent');
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('honours a server-advised retryAfterMs instead of the (large) backoff', async () => {
    let calls = 0;
    const fn = vi.fn(async () => {
      calls += 1;
      if (calls < 2) throw new HttpError(429, 'slow down', 5); // 5ms advised, not the huge base
      return 'ok';
    });
    // baseMs is huge: if the advised delay were ignored this would hang for ~30s.
    expect(await withRetry(fn, { baseMs: 10_000_000, retries: 3 })).toBe('ok');
    expect(fn).toHaveBeenCalledTimes(2);
  });

  describe('stopRetrying (#326)', () => {
    beforeEach(() => {
      vi.useFakeTimers();
      vi.spyOn(console, 'warn').mockImplementation(() => {});
    });

    afterEach(() => {
      vi.useRealTimers();
      vi.restoreAllMocks();
    });

    it('ends a wait at once and throws the last error, with no more tries', async () => {
      const last = new HttpError(429, 'slow down', 20_000);
      const fn = vi.fn(async () => {
        throw last;
      });
      const stop = new AbortController();

      const outcome = withRetry(fn, { stopRetrying: stop.signal }).catch((error) => error);
      await vi.advanceTimersByTimeAsync(1_000);
      stop.abort(new Error('quota spent elsewhere'));

      expect(await outcome).toBe(last);
      expect(vi.getTimerCount()).toBe(0);
      expect(fn).toHaveBeenCalledTimes(1);
    });

    it('does not cut short a try in progress', async () => {
      let finish: (value: string) => void = () => {};
      const fn = vi.fn(() => new Promise<string>((resolve) => (finish = resolve)));
      const stop = new AbortController();

      const pending = withRetry(fn, { stopRetrying: stop.signal });
      stop.abort();
      finish('ok');

      expect(await pending).toBe('ok');
    });

    it('lets `signal` win when both abort', async () => {
      const fn = vi.fn(async () => {
        throw new HttpError(503, 'down');
      });
      const limit = new AbortController();
      const stop = new AbortController();

      const outcome = withRetry(fn, { signal: limit.signal, stopRetrying: stop.signal }).catch(
        (error) => error,
      );
      await vi.advanceTimersByTimeAsync(100);
      limit.abort(new Error('time limit'));
      stop.abort();

      expect(await outcome).toMatchObject({ message: 'time limit' });
      expect(fn).toHaveBeenCalledTimes(1);
    });
  });
});

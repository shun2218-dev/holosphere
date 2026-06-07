import { describe, expect, it, vi } from 'vitest';

import { HttpError, isRetryableError, withRetry } from './retry';

describe('isRetryableError', () => {
  it('retries 429 and 5xx but not other 4xx', () => {
    expect(isRetryableError(new HttpError(429, 'rate'))).toBe(true);
    expect(isRetryableError(new HttpError(503, 'down'))).toBe(true);
    expect(isRetryableError(new HttpError(400, 'bad'))).toBe(false);
    expect(isRetryableError(new HttpError(403, 'quota'))).toBe(false);
    expect(isRetryableError(new HttpError(404, 'gone'))).toBe(false);
  });

  it('retries unknown/network errors', () => {
    expect(isRetryableError(new Error('socket hang up'))).toBe(true);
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
});

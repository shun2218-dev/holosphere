/**
 * Small retry helper shared by the ingestion API clients. A full-history backfill
 * issues hundreds of thousands of calls, so a single transient 429/5xx or network
 * blip must not abort the run — we retry with exponential backoff + jitter.
 */

/** An HTTP error that carries the status code so callers can decide retryability. */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
    /** Server-advised wait before retrying (e.g. a 429 `retryDelay`), in ms. */
    readonly retryAfterMs?: number,
  ) {
    super(message);
    this.name = 'HttpError';
  }
}

/**
 * Retry only what a retry can fix: rate limits (429) and transient server faults
 * (5xx), plus network errors (a thrown fetch with no HTTP status). A 4xx like
 * 400/403(quotaExceeded)/404 is permanent for this request — fail fast so the
 * caller skips it instead of hammering a doomed call.
 */
export function isRetryableError(error: unknown): boolean {
  if (error instanceof HttpError) {
    // A 429 that carries a `retryAfterMs` is a transient per-minute throttle — wait
    // it out. A 429 WITHOUT one is typically a hard cap (daily quota / billing), so
    // retrying is futile: fail fast and let the caller stop the run.
    if (error.status === 429) return error.retryAfterMs !== undefined;
    return error.status >= 500;
  }
  return true; // network / parse / unknown transport error
}

export interface RetryOptions {
  /** Extra attempts after the first (so total tries = retries + 1). */
  retries?: number;
  baseMs?: number;
  maxMs?: number;
  label?: string;
  isRetryable?: (error: unknown) => boolean;
}

export async function withRetry<T>(fn: () => Promise<T>, opts: RetryOptions = {}): Promise<T> {
  const {
    retries = 4,
    baseMs = 500,
    maxMs = 30_000,
    label = 'request',
    isRetryable = isRetryableError,
  } = opts;

  let attempt = 0;
  for (;;) {
    try {
      return await fn();
    } catch (error) {
      if (attempt >= retries || !isRetryable(error)) throw error;
      // Honour a server-advised delay (e.g. a 429 `retryDelay`) when present —
      // it reflects the real window to wait — otherwise exponential backoff.
      const advised = error instanceof HttpError ? error.retryAfterMs : undefined;
      const backoff = advised ?? Math.min(maxMs, baseMs * 2 ** attempt);
      const wait = Math.min(maxMs, backoff) + Math.random() * 250; // small jitter
      const detail = error instanceof Error ? error.message : String(error);
      console.warn(
        `[retry] ${label}: attempt ${attempt + 1}/${retries + 1} failed, retrying in ${Math.round(wait)}ms — ${detail}`,
      );
      await new Promise((resolve) => setTimeout(resolve, wait));
      attempt += 1;
    }
  }
}

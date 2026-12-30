/**
 * Small retry helper shared by the ingestion API clients. A full-history backfill
 * issues hundreds of thousands of calls, so a single transient 429/5xx or network
 * blip must not abort the run — we retry with exponential backoff + jitter.
 */

/**
 * Why a hard cap (see {@link isHardCap}) happened — the part the operator actually needs, because the
 * two causes demand OPPOSITE responses (#276):
 *
 *   - `billing-depleted` — the prepaid credits ran out. This does **not** heal on
 *     its own; waiting for "the quota to reset" is waiting forever.
 *   - `daily-quota` — the per-day allowance is spent. It comes back at midnight
 *     Pacific, so waiting is exactly right.
 *   - `unknown` — a hard-cap 429 whose body says neither. Stay neutral rather
 *     than guessing; a confident wrong diagnosis is what caused this issue.
 */
export type HardCapReason = 'billing-depleted' | 'daily-quota' | 'unknown';

/** An HTTP error that carries the status code so callers can decide retryability. */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
    /** Server-advised wait before retrying (e.g. a 429 `retryDelay`), in ms. */
    readonly retryAfterMs?: number,
    /** Set when this is a hard cap — see {@link HardCapReason}. */
    readonly hardCapReason?: HardCapReason,
  ) {
    super(message);
    this.name = 'HttpError';
  }
}

/**
 * Whether Gemini refused because an allowance is spent, which a retry can't fix: a 429
 * with no server-advised delay (daily quota or billing), or any 402. Google moved
 * depleted prepaid credits from 429 to 402 in 2026 (#645). This is the only place that
 * decides it.
 */
export function isHardCap(error: unknown): error is HttpError {
  if (!(error instanceof HttpError)) return false;
  return error.status === 402 || (error.status === 429 && error.retryAfterMs === undefined);
}

/**
 * Read the cause of a hard-cap 429 out of the response body.
 *
 * Google does not reliably hand us a machine-readable reason for a depleted
 * prepay balance — the signal is the prose in `error.message` — so this matches
 * text, and deliberately falls back to `unknown` instead of guessing. Nothing
 * about retry behaviour depends on the answer (a hard cap fails fast either
 * way); it only decides what we tell the operator.
 */
export function classifyHardCap(body: string): HardCapReason {
  // Deliberately NARROW: only wording that names the balance or the billing
  // account itself. Gemini's ordinary quota 429 carries "please check your plan
  // and billing details" — matching that would relabel a per-day quota (which
  // DOES come back at midnight) as a billing outage, sending the operator to
  // audit a balance that is fine. Reproducing this issue's mistake in the
  // opposite direction is worse than falling through to `unknown`.
  if (
    /prepayment credits are depleted|billing account (is )?(disabled|closed|not found)|billing is not enabled/i.test(
      body,
    )
  )
    return 'billing-depleted';
  if (/per[_-]?day|PerDay|daily limit/i.test(body)) return 'daily-quota';
  return 'unknown';
}

/**
 * The hard-cap reason for an error, or `null` when it is not a hard cap
 * (a transient throttle carries a server-advised `retryAfterMs`). A 402 means
 * "payment required", so it is always the billing, whatever its body says.
 *
 * Falls back to classifying the error MESSAGE when no reason was attached, so a
 * throw site that predates {@link classifyHardCap} — or one in another client —
 * still reports something useful: the message embeds the start of the body.
 */
export function hardCapReasonOf(error: unknown): HardCapReason | null {
  if (!isHardCap(error)) return null;
  if (error.status === 402) return 'billing-depleted';
  return error.hardCapReason ?? classifyHardCap(error.message);
}

/**
 * The operator-facing one-liner for a hard cap: does it heal on its own, and what
 * is the next move. Single source of truth — the Actions failure line, the repair
 * harness and the historical backfill all print this, so the wording can never
 * drift back into claiming "daily quota" for a billing outage.
 */
export function describeHardCap(reason: HardCapReason): string {
  switch (reason) {
    case 'billing-depleted':
      return 'the Gemini prepaid credits are depleted — this does NOT reset at midnight; top up billing in AI Studio (https://ai.studio/projects) before re-running';
    case 'daily-quota':
      return 'the Gemini per-day quota is exhausted — it resets at midnight Pacific, so re-run after that';
    case 'unknown':
      return 'a hard-cap Gemini 429 (per-day quota or depleted credits) — check the quota AND the billing balance in AI Studio before re-running';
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
  /**
   * Stop as soon as this aborts, even during a try that never settles or a wait
   * between tries. The signal's reason is thrown, and there are no more tries.
   * Pass the same signal to `fetch` so that the request is cancelled too.
   */
  signal?: AbortSignal;
  /**
   * Send no more tries once this aborts, but let the try in progress finish. A wait
   * between tries ends at once, and the last try's error is thrown. For work that
   * shares a quota: when one caller finds the quota spent, the others stop retrying
   * without losing a response that is already on its way (#326).
   */
  stopRetrying?: AbortSignal;
}

/** Settle like `promise`, but reject with the signal's reason if it aborts first. */
export function untilAborted<T>(promise: Promise<T>, signal: AbortSignal | undefined): Promise<T> {
  if (!signal) return promise;
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(signal.reason);
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', onAbort));
    if (signal.aborted) onAbort();
  });
}

/**
 * Wait `ms`, or until the signal aborts. An abort rejects with its reason and
 * clears the timer, so it can't keep a process or a function running.
 */
function waitFor(ms: number, signal: AbortSignal | undefined): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const elapsed = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, ms);
  });
  return untilAborted(elapsed, signal).finally(() => clearTimeout(timer));
}

export async function withRetry<T>(fn: () => Promise<T>, opts: RetryOptions = {}): Promise<T> {
  const {
    retries = 4,
    baseMs = 500,
    maxMs = 30_000,
    label = 'request',
    isRetryable = isRetryableError,
    signal,
    stopRetrying,
  } = opts;
  const waitSignal =
    signal && stopRetrying ? AbortSignal.any([signal, stopRetrying]) : (signal ?? stopRetrying);

  let attempt = 0;
  for (;;) {
    signal?.throwIfAborted();
    try {
      return await untilAborted(fn(), signal);
    } catch (error) {
      if (signal?.aborted || stopRetrying?.aborted || attempt >= retries || !isRetryable(error)) {
        throw error;
      }
      // Honour a server-advised delay (e.g. a 429 `retryDelay`) when present —
      // it reflects the real window to wait — otherwise exponential backoff.
      const advised = error instanceof HttpError ? error.retryAfterMs : undefined;
      const backoff = advised ?? Math.min(maxMs, baseMs * 2 ** attempt);
      const wait = Math.min(maxMs, backoff) + Math.random() * 250; // small jitter
      const detail = error instanceof Error ? error.message : String(error);
      console.warn(
        `[retry] ${label}: attempt ${attempt + 1}/${retries + 1} failed, retrying in ${Math.round(wait)}ms — ${detail}`,
      );
      try {
        await waitFor(wait, waitSignal);
      } catch (waitError) {
        // `signal` wins: its reason is what callers of a time limit expect.
        if (stopRetrying?.aborted && !signal?.aborted) throw error;
        throw waitError;
      }
      attempt += 1;
    }
  }
}

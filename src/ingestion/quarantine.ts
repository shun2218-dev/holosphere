/**
 * Quarantine policy for doomed extractions (R6).
 *
 * A video whose Gemini extraction fails at the CONTENT level (a blocked, empty or
 * unusable answer) stays out of the database, so the dedup gate re-attempts it on
 * every poll. The poll endpoint and `seed-historical.ts` record each such failure in
 * `ingestion_failures` (see `./failure-markers`), one row per video, and skip ids
 * that have reached the threshold below. Adding 1
 * is atomic, so overlapping runs never lose a failure. It isn't idempotent: each
 * failure counts, so overlapping runs can also go past the threshold. A later
 * success clears the marker.
 *
 * Classification matters: ONLY content-level failures count toward quarantine.
 * Transport faults and quota exhaustion are environmental — every video fails
 * while they last, and counting them would quarantine innocent videos. They have
 * no attempt limit, even if an earlier prompt in the same try was blocked.
 *
 * Content failures can also hit every video, such as when Google changes the
 * answer format. So before it retries a marked video, and after a content failure,
 * both check that an ordinary video still gets a usable answer (see
 * `./answer-check`, #355). If only some answers are bad, that check can still pass,
 * and good videos can be quarantined.
 *
 * Free of `server-only`/`@/db/client` so the poll route and standalone scripts
 * (the manual-override CLI) share one policy.
 */
import { HttpError } from './retry';

/**
 * Recorded content failures before a video is quarantined. If every failure is
 * recorded and runs don't overlap, a video that only has content failures gets 5
 * tries. Each try uses at most 4 prompts (see `extractStreamMetadata`), and each
 * prompt at most 9 HTTP requests: 20 prompts and 180 requests in total. Checks and
 * tries that aren't recorded are extra, so this isn't a cost limit. Since #376,
 * `seed-historical` tries count toward the same limit.
 */
export const QUARANTINE_AFTER_ATTEMPTS = 5;

/** Whether a video with this many recorded failures should be skipped by /poll. */
export function isQuarantined(failedAttempts: number): boolean {
  return failedAttempts >= QUARANTINE_AFTER_ATTEMPTS;
}

/**
 * Gemini answered, but the answer can't be used: it's incomplete, or its JSON or
 * shape is wrong. Blocked and empty answers are 422s instead. The message is saved
 * as the marker's `reason`, so it must never contain text from the answer. Never
 * use this for transport errors or our own bugs.
 *
 * It's here rather than in `./extract` so that tests can mock that whole module
 * without changing the policy.
 */
export class UnusableAnswerError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UnusableAnswerError';
  }
}

/**
 * A content-level extraction failure, which counts toward quarantine: an unusable
 * answer, or an HTTP 422. `extractStreamMetadata` throws 422s for blocked and empty
 * answers. An HTTP 422 from Gemini itself counts too.
 *
 * Nothing else counts, so nothing else has a try limit. 429s, 5xx and network errors
 * are environmental. Other 4xx errors can come from a wrong API key or model name, so
 * counting them could quarantine good videos. Other errors may be our own bugs.
 * Videos that only have these failures never get a marker. The poll endpoint puts
 * videos without markers first, so 12 of them can keep taking every slot.
 */
export function isExtractionContentFailure(error: unknown): boolean {
  return (
    error instanceof UnusableAnswerError || (error instanceof HttpError && error.status === 422)
  );
}

/**
 * A hard-cap Gemini 429 — a daily-quota/billing limit rather than a transient
 * per-minute throttle (those carry a short server-advised `retryAfterMs`).
 * Surfaced in the poll summary so the scheduler can alert on quota exhaustion.
 */
export function isQuotaExhausted(error: unknown): boolean {
  return error instanceof HttpError && error.status === 429 && error.retryAfterMs === undefined;
}

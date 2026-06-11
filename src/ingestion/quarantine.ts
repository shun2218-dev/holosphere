/**
 * Quarantine policy for doomed extractions (R6).
 *
 * A video whose Gemini extraction fails at the CONTENT level (a safety block /
 * empty response) stays out of the database, so the dedup gate re-attempts it on
 * every poll — unbounded spend that never succeeds. The poll endpoint records
 * each such failure in `ingestion_failures` (keyed on `video_id`, so increments
 * are idempotent under overlapping runs) and skips ids that have crossed the
 * threshold below. Since the block is non-deterministic, a handful of polls is a
 * genuine recovery window — most blocked videos heal on their own well before
 * quarantine; clearing the marker on a later success keeps the table honest.
 *
 * Classification matters: ONLY content-level failures count toward quarantine.
 * Transport faults and quota exhaustion are environmental — every video fails
 * while they last, and counting them would quarantine innocent videos.
 *
 * Free of `server-only`/`@/db/client` so the poll route and standalone scripts
 * (the manual-override CLI) share one policy.
 */
import { HttpError } from './retry';

/**
 * Content-level failures tolerated before a video is quarantined. Each failed
 * poll burns at most the extraction retry ladder (4 Gemini calls), so the
 * lifetime worst case for a truly doomed video is ~20 calls.
 */
export const QUARANTINE_AFTER_ATTEMPTS = 5;

/** Whether a video with this many recorded failures should be skipped by /poll. */
export function isQuarantined(failedAttempts: number): boolean {
  return failedAttempts >= QUARANTINE_AFTER_ATTEMPTS;
}

/**
 * A content-level extraction failure — the kind that marks the *video* as doomed
 * and counts toward quarantine. `extractStreamMetadata` throws these as HTTP 422
 * (blocked prompt/response, no text content); anything else (429s, 5xx, network)
 * is environmental and must not push a video toward quarantine.
 */
export function isExtractionContentFailure(error: unknown): boolean {
  return error instanceof HttpError && error.status === 422;
}

/**
 * A hard-cap Gemini 429 — a daily-quota/billing limit rather than a transient
 * per-minute throttle (those carry a short server-advised `retryAfterMs`).
 * Surfaced in the poll summary so the scheduler can alert on quota exhaustion.
 */
export function isQuotaExhausted(error: unknown): boolean {
  return error instanceof HttpError && error.status === 429 && error.retryAfterMs === undefined;
}

import { timingSafeEqual } from 'node:crypto';

/**
 * Constant-time string comparison so secret validation (API tokens, Basic Auth
 * credentials) has no timing side-channel. Length is compared first — that leaks
 * only the secret's length, never its contents — and equal-length inputs are then
 * compared byte-for-byte without early exit via `node:crypto.timingSafeEqual`.
 *
 * Single source of truth: every secret comparison in the app routes through here
 * (see `src/ingestion/auth.ts`, `src/security/storybook-auth.ts`).
 */
export function timingSafeStringEqual(a: string, b: string): boolean {
  const aBuf = Buffer.from(a, 'utf8');
  const bBuf = Buffer.from(b, 'utf8');
  if (aBuf.length !== bBuf.length) return false;
  return timingSafeEqual(aBuf, bBuf);
}

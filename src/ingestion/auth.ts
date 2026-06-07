import { timingSafeEqual } from 'node:crypto';

/** Constant-time string compare so token validation has no timing side-channel. */
function safeEqual(a: string, b: string): boolean {
  const aBuf = Buffer.from(a, 'utf8');
  const bBuf = Buffer.from(b, 'utf8');
  if (aBuf.length !== bBuf.length) return false;
  return timingSafeEqual(aBuf, bBuf);
}

/**
 * Static Bearer-token gate shared by every ingestion endpoint. The expected
 * secret lives only in `INGEST_API_KEY`; if it is unset we fail closed (reject
 * everything) rather than exposing an open write/poll endpoint.
 */
export function isIngestAuthorized(request: Request): boolean {
  const expected = process.env.INGEST_API_KEY;
  if (!expected) {
    console.warn('[ingestion] INGEST_API_KEY is not configured — rejecting all requests');
    return false;
  }
  const header = request.headers.get('authorization');
  if (!header?.startsWith('Bearer ')) return false;
  return safeEqual(header.slice('Bearer '.length), expected);
}

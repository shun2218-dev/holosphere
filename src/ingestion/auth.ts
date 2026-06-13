import { timingSafeStringEqual } from '@/security/timing-safe-equal';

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
  return timingSafeStringEqual(header.slice('Bearer '.length), expected);
}

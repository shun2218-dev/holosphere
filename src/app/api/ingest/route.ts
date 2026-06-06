import { timingSafeEqual } from 'node:crypto';

import { revalidateTag } from 'next/cache';

import { ingestStream } from '@/db/ingest';
import { STREAMS_TAG } from '@/db/tags';

import { streamIngestSchema } from './schema';

/**
 * Ingestion webhook: `POST /api/ingest`.
 *
 * Receives a single structured `Stream` payload from the external automation
 * tool (n8n), authenticates it, validates it strictly against the domain model,
 * persists it transactionally, then invalidates the dashboard's streams cache.
 *
 * Runs on the default Node.js runtime (Route Handlers are Node by default, and
 * the `server-only` db client reaches `pg`/`@vercel/postgres`). Note: with Cache
 * Components enabled, an explicit `export const runtime` segment config is
 * rejected at build time, so we rely on the default rather than setting it.
 */

/** Constant-time string compare so token validation has no timing side-channel. */
function safeEqual(a: string, b: string): boolean {
  const aBuf = Buffer.from(a, 'utf8');
  const bBuf = Buffer.from(b, 'utf8');
  if (aBuf.length !== bBuf.length) return false;
  return timingSafeEqual(aBuf, bBuf);
}

/**
 * Static Bearer-token gate. The expected secret lives only in the environment;
 * if it is unset we fail closed (treat every request as unauthorized) rather
 * than booting an open write endpoint.
 */
function isAuthorized(request: Request): boolean {
  const expected = process.env.INGEST_API_KEY;
  if (!expected) {
    console.warn('[ingest] INGEST_API_KEY is not configured — rejecting all requests');
    return false;
  }

  const header = request.headers.get('authorization');
  if (!header?.startsWith('Bearer ')) return false;

  return safeEqual(header.slice('Bearer '.length), expected);
}

/** Postgres foreign-key violation — i.e. the payload references a talent that doesn't exist. */
function isForeignKeyViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === '23503'
  );
}

export async function POST(request: Request): Promise<Response> {
  if (!isAuthorized(request)) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const parsed = streamIngestSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: 'Validation failed', issues: parsed.error.issues },
      { status: 422 },
    );
  }

  try {
    await ingestStream(parsed.data);
  } catch (error) {
    // An unknown hostId/participant is a client error (bad reference), not a
    // server fault — surface it as 422 without echoing DB internals.
    if (isForeignKeyViolation(error)) {
      return Response.json(
        { error: 'Payload references an unknown talent (hostId/participantIds)' },
        { status: 422 },
      );
    }
    // Anything else is a genuine server fault: log the detail server-side, return
    // a generic message so we never leak DB/driver internals to the caller.
    console.error('[ingest] failed to persist stream', error);
    return Response.json({ error: 'Failed to persist stream' }, { status: 500 });
  }

  // Webhook from an external system → expire the streams cache immediately so the
  // dashboard reflects the new data on the very next request.
  revalidateTag(STREAMS_TAG, { expire: 0 });

  return Response.json({ ok: true, id: parsed.data.id }, { status: 200 });
}

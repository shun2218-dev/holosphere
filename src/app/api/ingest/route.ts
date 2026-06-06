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
 * The handler talks to `pg`/`@vercel/postgres` through the `server-only` db
 * client, so it must run on the Node.js runtime (not edge).
 */
export const runtime = 'nodejs';

/**
 * Static Bearer-token gate. The expected secret lives only in the environment;
 * if it is unset we fail closed (treat every request as unauthorized) rather
 * than booting an open write endpoint.
 */
function isAuthorized(request: Request): boolean {
  const expected = process.env.INGEST_API_KEY;
  if (!expected) return false;

  const header = request.headers.get('authorization');
  if (!header?.startsWith('Bearer ')) return false;

  const token = header.slice('Bearer '.length);
  return token === expected;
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
    return Response.json(
      { error: 'Failed to persist stream', detail: String(error) },
      { status: 500 },
    );
  }

  // Webhook from an external system → expire the streams cache immediately so the
  // dashboard reflects the new data on the very next request.
  revalidateTag(STREAMS_TAG, { expire: 0 });

  return Response.json({ ok: true, id: parsed.data.id }, { status: 200 });
}

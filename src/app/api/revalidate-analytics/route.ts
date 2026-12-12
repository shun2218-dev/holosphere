import { revalidateTag } from 'next/cache';

import { ANALYTICS_TAG } from '@/db/tags';
import { isIngestAuthorized } from '@/ingestion/auth';

/**
 * Analytics cache-bust hook: `POST /api/revalidate-analytics` (#114).
 *
 * The nightly `src/scripts/refresh-analytics.ts` job POSTs here once its rollups land so the
 * macro dashboard reflects the fresh `analytics_snapshots` from the next visit on, instead
 * of waiting out the full `cacheLife('hours')` ISR window. `revalidateTag` is a server-only
 * primitive that cannot run from that bare Node script (no request context) — this Route
 * Handler is the server-side entry point the script calls.
 *
 * Bearer-authed with the shared `INGEST_API_KEY` (fails closed if unset, via
 * {@link isIngestAuthorized}). It busts **only** {@link ANALYTICS_TAG} — never STREAMS/
 * TALENTS — so it can never over-invalidate an unrelated cache, and it is idempotent, so a
 * retried call is harmless. It uses the `'max'` profile, which the bundled Next.js guide
 * recommends (revalidateTag.md, #310): the entry is marked stale, so the next visit still gets
 * the page at once (with the previous numbers) and starts the refresh, and the visits after it
 * get the new numbers. `{ expire: 0 }` would make that first visit wait for the whole page to
 * be read and rendered again. The pages already show numbers up to an hour old
 * (`cacheLife('hours')`), so this adds no new kind of staleness.
 *
 * Runs on the default Node.js runtime — with Cache Components enabled an explicit `runtime`
 * segment config is rejected at build time, so we rely on the default, like `api/ingest`.
 */
export async function POST(request: Request): Promise<Response> {
  if (!isIngestAuthorized(request)) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 });
  }

  revalidateTag(ANALYTICS_TAG, 'max');

  return Response.json({ ok: true, tag: ANALYTICS_TAG }, { status: 200 });
}

import 'server-only';

import { isNotNull } from 'drizzle-orm';

import { db } from '@/db/client';
import { talents } from '@/db/schema';
import { isIngestAuthorized } from '@/ingestion/auth';
import { channelRssUrl } from '@/ingestion/youtube';

/**
 * `GET /api/ingestion/channels` — the roster of talents that have a registered
 * YouTube channel, for the scheduler (n8n) to fan out over. Each entry carries
 * the talent id (the deterministic host), the channel id, and the ready-made RSS
 * feed URL so the trigger never has to know how to build it. Bearer-authed with
 * `INGEST_API_KEY`, same as the write endpoints.
 *
 * GET Route Handlers are not cached by default, which is what we want — the
 * registry changes as channels are filled in and the scheduler should always
 * see the current set.
 */
export async function GET(request: Request): Promise<Response> {
  if (!isIngestAuthorized(request)) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const rows = await db
    .select({
      talentId: talents.id,
      name: talents.name,
      channelId: talents.youtubeChannelId,
    })
    .from(talents)
    .where(isNotNull(talents.youtubeChannelId));

  const channels = rows.map((row) => ({
    talentId: row.talentId,
    name: row.name,
    // Non-null by construction: the WHERE filters out unregistered talents.
    channelId: row.channelId as string,
    rssUrl: channelRssUrl(row.channelId as string),
  }));

  return Response.json({ count: channels.length, channels });
}

// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { GET } from './route';

vi.mock('server-only', () => ({}));
const runQuery = vi.hoisted(() => vi.fn());
// Real Drizzle builds the statement; only the connection is fake.
vi.mock('@/db/client', async () => {
  const { drizzle } = await import('drizzle-orm/pg-proxy');
  return { db: drizzle(runQuery) };
});

beforeEach(() => {
  vi.stubEnv('INGEST_API_KEY', 'test-key');
  runQuery.mockReset();
  runQuery.mockResolvedValue({ rows: [['miko', 'Sakura Miko', 'UC-miko']] });
});
afterEach(() => {
  vi.unstubAllEnvs();
});

const get = (key: string) =>
  GET(new Request('https://example.com/api', { headers: { authorization: `Bearer ${key}` } }));

it('turns a wrong key away without reading the database', async () => {
  const response = await get('wrong');
  expect(response.status).toBe(401);
  expect(runQuery).not.toHaveBeenCalled();
});

it('lists the talents that have a channel, each with its feed', async () => {
  const response = await get('test-key');
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({
    count: 1,
    channels: [
      {
        talentId: 'miko',
        name: 'Sakura Miko',
        channelId: 'UC-miko',
        rssUrl: 'https://www.youtube.com/feeds/videos.xml?channel_id=UC-miko',
      },
    ],
  });
  expect(runQuery.mock.calls[0][0]).toContain('"youtube_channel_id" is not null');
});

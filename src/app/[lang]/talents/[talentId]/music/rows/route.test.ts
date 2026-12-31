// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { TALENTS } from '@/data/hololive';
import type { MusicVideo } from '@/domain/video/music';

import { GET } from './route';

vi.mock('server-only', () => ({}));
// Outside Next there is no cache to configure.
vi.mock('next/cache', () => ({ cacheLife: () => {}, cacheTag: () => {} }));

const short = (i: number): MusicVideo => ({
  id: `short-${String(i).padStart(3, '0')}`,
  title: `Short ${i}`,
  hostId: 'pekora',
  participantIds: ['pekora'],
  // One every two days, newest first: 250 of them over two years.
  startedAt: new Date(Date.UTC(2026, 10, 30) - i * 2 * 86_400_000).toISOString(),
  durationMin: 1,
  kind: 'solo',
  // One song's tag on all of them: on 歌 they would link to its page.
  tags: ['cover', 'bibideba'],
  viewCount: 1000 - i,
  likeCount: null,
  commentCount: null,
});
const SHORTS = Array.from({ length: 250 }, (_, i) => short(i));

const reads = vi.hoisted(() => ({ karaoke: [] as string[] }));
vi.mock('@/db/queries', () => ({
  getTalents: async () => TALENTS,
  getMusicCatalog: async () => ({ videos: SHORTS, statsAsOf: null }),
  getTalentKaraokeVideos: async (talentId: string) => {
    reads.karaoke.push(talentId);
    return [];
  },
  // Empty right after the migration (#432): every gain is 「—」.
  getTalentSongGains: async () => ({}),
}));

beforeEach(() => {
  reads.karaoke = [];
});

const get = (talentId: string, query: string, lang = 'ja') =>
  GET(new Request(`https://x.test/${lang}/talents/${talentId}/music/rows?${query}`), {
    params: Promise.resolve({ lang, talentId }),
  });

type Body = {
  groups: { key: string; count: string; rows: { id: string; kind: string; hub: unknown }[] }[];
  next: number | null;
};
const rowIds = (body: Body) => body.groups.flatMap((group) => group.rows.map((row) => row.id));

describe('GET /[lang]/talents/[talentId]/music/rows', () => {
  it('sends the next 96 rows only, and where the batch after starts', async () => {
    const response = await get('pekora', 'tab=shorts&from=96');
    expect(response.status).toBe(200);
    const body = (await response.json()) as Body;
    expect(rowIds(body)).toEqual(SHORTS.slice(96, 192).map((v) => v.id));
    expect(body.next).toBe(192);
    // Tagged covers, but on the Shorts tab each row says Shorts (#428).
    // and has no song page link (#428).
    expect(body.groups[0].rows[0]).toMatchObject({ kind: 'Shorts', original: false, hub: null });
    // Shared caches may keep a batch for a while; robots never index it.
    expect(response.headers.get('cache-control')).toBe(
      'public, s-maxage=300, stale-while-revalidate=3600',
    );
    expect(response.headers.get('x-robots-tag')).toBe('noindex');
    // A year split across batches keeps its full count.
    expect(body.groups.map((group) => group.key)).toEqual(['2026', '2025']);
  });

  it('the last batch is the rest, with nothing after it', async () => {
    const body = (await (await get('pekora', 'tab=shorts&from=192', 'en')).json()) as Body;
    expect(rowIds(body)).toEqual(SHORTS.slice(192).map((v) => v.id));
    expect(body.next).toBeNull();
    const past = (await (await get('pekora', 'tab=shorts&from=960')).json()) as Body;
    expect(past).toEqual({ groups: [], next: null, total: 250 });
  });

  it('reads a repeated param as the page does: the first value', async () => {
    const byViews = (await (
      await get('pekora', 'tab=shorts&sort=views&sort=new&from=96')
    ).json()) as Body;
    expect(byViews.groups.map((group) => group.key)).toEqual(['all']);
    const newest = (await (
      await get('pekora', 'tab=shorts&sort=new&sort=views&from=96')
    ).json()) as Body;
    expect(newest.groups.map((group) => group.key)).toEqual(['2026', '2025']);
  });

  it('follows the view: sorted by views, one group', async () => {
    const body = (await (await get('pekora', 'tab=shorts&sort=views&from=96')).json()) as Body;
    expect(body.groups.map((group) => group.key)).toEqual(['all']);
    expect(rowIds(body)).toHaveLength(96);
  });

  it.each(['', 'from=0', 'from=50', 'from=-96', 'from=abc'])('refuses %s', async (query) => {
    expect((await get('pekora', `tab=shorts&${query}`)).status).toBe(400);
    expect(reads.karaoke).toEqual([]);
  });

  it('an unknown talent is not found, and its karaoke is never read', async () => {
    expect((await get('no-such-talent', 'from=96')).status).toBe(404);
    expect((await get('%E0%A4%A', 'from=96')).status).toBe(404);
    expect((await get('pekora', 'from=96', 'xx')).status).toBe(404);
    expect(reads.karaoke).toEqual([]);
  });
});

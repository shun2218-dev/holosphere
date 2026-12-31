// @vitest-environment node
import { renderToReadableStream } from 'react-dom/server.edge';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { TALENTS } from '@/data/hololive';
import type { HostTotals } from '@/domain/branch/branch-view';
import type { Talent } from '@/domain/types';
import type { MusicVideo } from '@/domain/video/music';

import NotFound from '../../not-found';
import BranchPage, { generateMetadata, generateStaticParams } from './page';

vi.mock('server-only', () => ({}));
// Outside Next there is no cache to configure.
vi.mock('next/cache', () => ({ cacheLife: () => {}, cacheTag: () => {} }));

vi.mock('next/server', () => ({ connection: async () => {} }));

const reads = vi.hoisted(() => ({
  count: 0,
  roster: [] as Talent[],
  totals: [] as HostTotals[],
  videos: [] as MusicVideo[],
}));

vi.mock('@/db/queries', () => ({
  getTalents: async () => {
    reads.count += 1;
    return reads.roster;
  },
  getHostTotals: async () => reads.totals,
  getMusicCatalog: async () => ({ videos: reads.videos, statsAsOf: null }),
}));

const pageFor = (branch: string, lang = 'en') =>
  BranchPage({ params: Promise.resolve({ lang, branch }) });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-30T03:00:00Z') });
});

afterEach(() => {
  vi.useRealTimers();
  reads.roster = [];
  reads.totals = [];
  reads.videos = [];
});

const song = (id: string, hostId: string, over: Partial<MusicVideo> = {}) =>
  ({
    id,
    title: id,
    hostId,
    participantIds: [hostId],
    startedAt: '2026-12-29T03:00:00.000Z',
    durationMin: 4,
    kind: 'solo',
    tags: ['cover'],
    viewCount: 987_654,
    ...over,
  }) as MusicVideo;

/** One section of the page, up to the next one. */
const sectionOf = (html: string, id: string) =>
  html.split('<section').find((part) => part.includes(`data-testid="branch-${id}"`)) ?? '';

const idsIn = (html: string) =>
  [...html.matchAll(/<a[^>]*href="\/ja\/talents\/([a-z0-9-]+)"/g)].map((match) => match[1]);

/** The page's HTML, without React's comments between pieces of text. */
const htmlFor = async (branch: string, lang: string) => {
  const stream = await renderToReadableStream(await pageFor(branch, lang));
  await stream.allReady;
  return (await new Response(stream).text()).replaceAll('<!-- -->', '');
};

/** The sentence under the name (#445), as text. */
const summaryOf = (html: string) =>
  /data-testid="branch-summary"[^>]*>([\s\S]*?)<\/span><\/p>/
    .exec(html)?.[1]
    .replace(/<[^>]+>/g, '');

// The page itself is the not-found view, not a part of it under `<Suspense>`, and the
// metadata calls `notFound()`: together they make a real 404 (#284, `missing/page.tsx`).
it.each([
  'no-such-branch',
  'jpn',
  'dev',
])('/en/branches/%s is not found before anything streams', async (branch) => {
  expect(await pageFor(branch)).toEqual(<NotFound />);
  await expect(
    generateMetadata({ params: Promise.resolve({ lang: 'en', branch }) }),
  ).rejects.toMatchObject({ digest: 'NEXT_HTTP_ERROR_FALLBACK;404' });
  expect(reads.count).toBe(0);
});

it('lets every branch it prerenders through', async () => {
  for (const { branch } of generateStaticParams()) {
    await expect(pageFor(branch)).resolves.not.toEqual(<NotFound />);
  }
});

it('says how many are active in how many groups, as the list has them (#445)', async () => {
  reads.roster = TALENTS;
  const html = await htmlFor('jp', 'ja');
  const groups = sectionOf(html, 'groups');
  const count = [...groups.matchAll(/data-testid="branch-group-/g)].length;
  // Fubuki is in two groups, and counted once (#654).
  const everyone = idsIn(groups);
  expect(everyone.filter((id) => id === 'fubuki')).toHaveLength(2);
  const members = new Set(everyone).size;
  expect([count, members]).toEqual([11, 43]);
  expect(html).toContain('"numberOfItems":43');
  expect(summaryOf(html)).toBe(
    `hololive JP では、0期生から2026年デビューのアソビ★まわり隊！まで、${count}グループの${members}人のタレントが活動しています。`,
  );
});

it('says one group in its own words, in English, and keeps the old line with nobody (#445)', async () => {
  reads.roster = TALENTS.filter((talent) => talent.generation === 'en_justice');
  const html = await htmlFor('en', 'en');
  expect(summaryOf(html)).toMatch(/^hololive EN has \d active talents in Justice\.$/);
  reads.roster = [];
  const empty = await htmlFor('id', 'en');
  expect(empty).not.toContain('data-testid="branch-summary"');
  expect(empty).toContain('data-testid="branch-empty"');
  expect(empty).not.toContain('<section');
});

it('writes the totals in the page language, in whole hours when large (#378, #457)', async () => {
  reads.roster = TALENTS;
  const total = (html: string, id: string) =>
    new RegExp(`data-testid="branch-total-${id}">([^<]+)<`).exec(html)?.[1];
  const host = 'gigi-murin';
  // 159815h 41m, the total that ran out of its card on a phone.
  reads.totals = [
    { hostId: host, streamCount: 70_857, liveMinutes: 9_588_941 },
    { hostId: 'sora', streamCount: 5, liveMinutes: 5 },
  ];
  const ja = await htmlFor('en', 'ja');
  expect([total(ja, 'streams'), total(ja, 'airtime')]).toEqual(['70,857本', '159,816時間']);
  const en = await htmlFor('en', 'en');
  expect([total(en, 'streams'), total(en, 'airtime')]).toEqual(['70,857', '159,816h']);
  reads.totals = [{ hostId: host, streamCount: 1, liveMinutes: 3508 }];
  expect(total(await htmlFor('en', 'ja'), 'airtime')).toBe('58時間28分');
});

it('has the branch’s next three lives, with only its own people', async () => {
  reads.roster = TALENTS;
  const html = sectionOf(await htmlFor('id', 'ja'), 'lives');
  expect([...html.matchAll(/data-testid="live-([^"]+)"/g)].length).toBeLessThanOrEqual(3);
  const names = TALENTS.filter(({ generation }) => !generation.startsWith('id_'));
  for (const { nameJp } of names) if (nameJp) expect(html).not.toContain(nameJp);
  expect(html).toContain('ID の出演者：');
});

it('has six of the songs that /music?branch= lists, their number, and no views', async () => {
  reads.roster = TALENTS;
  reads.videos = [
    song('short', 'sora', { durationMin: 1 }),
    song('risu-song', 'ayunda-risu'),
    ...Array.from({ length: 8 }, (_, index) => song(`song-${index}`, 'sora')),
  ];
  const html = sectionOf(await htmlFor('jp', 'ja'), 'songs');
  expect([...html.matchAll(/data-testid="branch-song-([^"]+)"/g)].map((match) => match[1])).toEqual(
    ['song-0', 'song-1', 'song-2', 'song-3', 'song-4', 'song-5'],
  );
  expect(html).toContain('href="/ja/music?branch=jp"');
  expect(html).toContain('JP の歌の動画を8本すべて見る');
  expect(html).not.toMatch(/987|98万/);
});

it('has the active members’ birthdays and anniversaries of 30 days in Japan, by date', async () => {
  reads.roster = TALENTS;
  // Still 29 December in UTC, already the 30th in Japan.
  vi.setSystemTime(new Date('2026-12-29T15:30:00Z'));
  const html = sectionOf(await htmlFor('jp', 'ja'), 'celebrations');
  expect(idsIn(html)).toEqual(['himemori-luna', 'pekora']);
  expect(html).toContain('デビュー7周年');
});

it('leaves out an empty section and the link to it', async () => {
  reads.roster = TALENTS;
  vi.setSystemTime(new Date('2099-01-01T03:00:00Z'));
  const html = await htmlFor('en', 'ja');
  expect(sectionOf(html, 'lives')).toBe('');
  expect(sectionOf(html, 'songs')).toBe('');
  expect(html).not.toContain('href="#lives"');
  expect(html).not.toContain('href="#songs"');
});

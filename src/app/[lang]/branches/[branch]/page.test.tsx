// @vitest-environment node
import { renderToReadableStream } from 'react-dom/server.edge';
import { afterEach, expect, it, vi } from 'vitest';

import { TALENTS } from '@/data/hololive';
import type { Stream, Talent } from '@/domain/types';

import NotFound from '../../not-found';
import BranchPage, { generateMetadata, generateStaticParams } from './page';

vi.mock('server-only', () => ({}));

const reads = vi.hoisted(() => ({ count: 0, roster: [] as Talent[], streams: [] as Stream[] }));

vi.mock('@/db/queries', () => ({
  getTalents: async () => {
    reads.count += 1;
    return reads.roster;
  },
  getStreams: async () => {
    reads.count += 1;
    return reads.streams;
  },
}));

const pageFor = (branch: string, lang = 'en') =>
  BranchPage({ params: Promise.resolve({ lang, branch }) });

afterEach(() => {
  reads.roster = [];
  reads.streams = [];
});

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
  expect(reads.count).toBe(0);
});

it('says how many are active in how many groups, with the members number (#445)', async () => {
  reads.roster = TALENTS;
  const html = await htmlFor('jp', 'ja');
  const members = /data-testid="branch-stat-members">([^<]+)</.exec(html)?.[1];
  // Each group in the list once, as the list labels them.
  // Someone in two is written 「JP 1期生・ゲーマーズ」 (#654), each part in its own box.
  const groups = new Set(
    [...html.matchAll(/>JP ([^<]+)<\/span>/g)].map((match) => match[1].replace(/・$/, '')),
  ).size;
  expect(summaryOf(html)).toBe(
    `hololive JP では、0期生から2026年デビューのアソビ★まわり隊！まで、${groups}グループの${members}人のタレントが活動しています。`,
  );
});

it('says one group in its own words, in English, and keeps the old line with nobody (#445)', async () => {
  reads.roster = TALENTS.filter((talent) => talent.generation === 'en_justice');
  const html = await htmlFor('en', 'en');
  const members = /data-testid="branch-stat-members">([^<]+)</.exec(html)?.[1];
  expect(summaryOf(html)).toBe(`hololive EN has ${members} active talents in Justice.`);
  reads.roster = [];
  expect(await htmlFor('id', 'en')).not.toContain('data-testid="branch-summary"');
});

it('writes the total airtime in the page language, in whole hours when large (#378, #457)', async () => {
  reads.roster = TALENTS;
  const host = TALENTS.find((talent) => talent.generation === 'en_justice');
  // 159815h 41m, the total that ran out of its card on a phone.
  reads.streams = [{ hostId: host?.id, durationMin: 9_588_941 } as Stream];
  const airtime = (html: string) => /data-testid="branch-stat-airtime">([^<]+)</.exec(html)?.[1];
  expect(airtime(await htmlFor('en', 'ja'))).toBe('159,816時間');
  expect(airtime(await htmlFor('en', 'en'))).toBe('159,816h');
  reads.streams = [{ hostId: host?.id, durationMin: 3508 } as Stream];
  expect(airtime(await htmlFor('en', 'ja'))).toBe('58時間28分');
});

it('has Fubuki once, with both groups, and the same head count (#654)', async () => {
  reads.roster = TALENTS;
  const html = await htmlFor('jp', 'ja');
  expect(html).toContain('data-testid="branch-stat-members">43<');
  expect(html).toContain('"numberOfItems":43');
  expect(html.match(/<a[^>]*href="\/ja\/talents\/fubuki"/g)).toHaveLength(1);
  // The label right after their link, before the next person's.
  const at = (id: string) => html.indexOf(`href="/ja/talents/${id}"`);
  expect(html.slice(at('fubuki'), at('mio'))).toMatch(
    />JP 1期生・<\/span><wbr\/?><span[^>]*>ゲーマーズ</,
  );
});

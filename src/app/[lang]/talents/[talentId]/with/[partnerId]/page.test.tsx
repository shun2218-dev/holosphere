// @vitest-environment node
import { renderToReadableStream } from 'react-dom/server.edge';
import { afterEach, expect, it, vi } from 'vitest';

import { TALENTS } from '@/data/hololive';
import {
  buildPairSummary,
  filterPairStreams,
  type PairHost,
  type PairStreamFact,
  pairHostOf,
  type TalentPair,
} from '@/domain/talent/talent-pair';

import TalentPairPage from './page';

vi.mock('server-only', () => ({}));

const navigation = vi.hoisted(() => ({
  notFound: vi.fn(() => {
    throw new Error('NEXT_NOT_FOUND');
  }),
  permanentRedirect: vi.fn((url: string) => {
    throw new Error(`NEXT_REDIRECT ${url}`);
  }),
}));
vi.mock('next/navigation', () => navigation);

const data = vi.hoisted(() => ({ facts: [] as PairStreamFact[] }));
const reads = vi.hoisted(() => [] as [string, string, string | null, number][]);

// A small stand-in for the database read, built from the same domain functions.
vi.mock('@/db/queries', () => ({
  getTalents: async () => TALENTS,
  getLatestStreamDate: async () => '2026-10-25T12:00:00Z',
  getTalentPairStreams: async (pair: TalentPair, host: PairHost | null, page: number) => {
    reads.push([pair.first, pair.second, host, page]);
    const filtered = filterPairStreams(data.facts, pair, host);
    return {
      summary: buildPairSummary(data.facts, pair),
      filteredCount: filtered.length,
      page: 1,
      totalPages: 1,
      rows: filtered.map((fact) => ({
        id: fact.id,
        title: `title ${fact.id}`,
        startedAt: fact.startedAt,
        durationMin: 60,
        host: pairHostOf(fact.hostId, pair),
      })),
    };
  },
}));

afterEach(() => {
  data.facts = [];
  reads.length = 0;
  vi.clearAllMocks();
});

const htmlOf = async (
  lang: string,
  talentId: string,
  partnerId: string,
  query: Record<string, string> = {},
) => {
  const errors: unknown[] = [];
  const stream = await renderToReadableStream(
    <TalentPairPage
      params={Promise.resolve({ lang, talentId, partnerId })}
      searchParams={Promise.resolve(query)}
    />,
    {
      onError: (error) => {
        errors.push(error);
      },
    },
  );
  await stream.allReady;
  const html = (await new Response(stream).text()).replaceAll('<!-- -->', '');
  return { html, errors };
};

it('shows both names, the count and the streams in the canonical order', async () => {
  data.facts = [
    { id: 'v1', hostId: 'miko', startedAt: '2026-09-02T12:00:00Z' },
    { id: 'v2', hostId: 'fubuki', startedAt: '2025-01-03T12:00:00Z' },
  ];
  const { html, errors } = await htmlOf('ja', 'hoshimachi-suisei', 'miko');
  expect(errors).toEqual([]);
  expect(html).toContain('星街すいせい');
  expect(html).toContain('さくらみこ');
  expect(html).toMatch(/同じ配信に出ていた回数<span[^>]*>2<\/span>回/);
  expect(html).toContain('data-testid="pair-row-v1"');
  expect(html).toContain('さくらみこの配信');
  // Both talents' page colours make the background.
  expect(html).toContain('linear-gradient(135deg in oklab');
  expect(reads).toEqual([['hoshimachi-suisei', 'miko', null, 1]]);
});

it('redirects the swapped order to the canonical one, with its query', async () => {
  const { errors } = await htmlOf('ja', 'miko', 'hoshimachi-suisei', { host: 'miko', page: '2' });
  expect(navigation.permanentRedirect).toHaveBeenCalledWith(
    '/ja/talents/hoshimachi-suisei/with/miko?host=miko&page=2',
  );
  expect(errors).not.toEqual([]);
  expect(reads).toEqual([]);
});

it.each([
  ['an unknown id', 'hoshimachi-suisei', 'nobody'],
  ['an unknown first id', 'nobody', 'miko'],
  ['the same id twice', 'miko', 'miko'],
  ['an id that cannot be decoded', '%E0%A4%A', 'miko'],
])('is not found for %s', async (_, talentId, partnerId) => {
  await htmlOf('en', talentId, partnerId);
  expect(navigation.notFound).toHaveBeenCalled();
  expect(reads).toEqual([]);
});

it('says so, with both pages, when the two were never in a stream together', async () => {
  const { html } = await htmlOf('ja', 'hoshimachi-suisei', 'miko');
  expect(html).toContain('2人が一緒に出た配信はまだありません');
  expect(html).toContain('href="/ja/talents/miko"');
  expect(html).not.toContain('data-testid="pair-count"');
});

it('shows every stream when the filter asked for has none', async () => {
  data.facts = [{ id: 'v1', hostId: 'miko', startedAt: '2026-09-02T12:00:00Z' }];
  const { html } = await htmlOf('en', 'hoshimachi-suisei', 'miko', { host: 'others' });
  expect(reads).toEqual([
    ['hoshimachi-suisei', 'miko', 'others', 1],
    ['hoshimachi-suisei', 'miko', null, 1],
  ]);
  expect(html).toContain('data-testid="pair-row-v1"');
  expect(html).toMatch(
    /data-testid="pair-filter-all"[^>]*aria-current="page"|aria-current="page"[^>]*data-testid="pair-filter-all"/,
  );
});

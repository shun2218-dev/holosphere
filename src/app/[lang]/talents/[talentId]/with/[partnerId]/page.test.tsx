// @vitest-environment node
import { renderToReadableStream } from 'react-dom/server.edge';
import { afterEach, expect, it, vi } from 'vitest';

import { TALENTS } from '@/data/hololive';
import { buildPairSummary } from '@/domain/talent/pair-summary';
import {
  type PairHost,
  type PairStreamFact,
  pairHostOf,
  type TalentPair,
} from '@/domain/talent/talent-pair';
import { talentNameColor } from '@/domain/talent/talent-theme';
import type { Talent } from '@/domain/types';

import TalentPairPage, { generateMetadata } from './page';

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

const data = vi.hoisted(() => ({
  facts: [] as PairStreamFact[],
  talents: null as Talent[] | null,
}));
const reads = vi.hoisted(() => [] as [string, string, string | null, number][]);

// A small stand-in for the database read, built from the same domain functions.
vi.mock('@/db/queries', () => ({
  getTalents: async () => data.talents ?? TALENTS,
  getLatestStreamDate: async () => '2026-10-25T12:00:00Z',
  getTalentPairStreams: async (pair: TalentPair, host: PairHost | null, page: number) => {
    reads.push([pair.first, pair.second, host, page]);
    const filtered = data.facts.filter(
      (fact) => host === null || pairHostOf(fact.hostId, pair) === host,
    );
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
  data.talents = null;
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

it('shows both names, the count and the streams', async () => {
  data.facts = [
    {
      id: 'v1',
      hostId: 'miko',
      startedAt: '2026-09-02T12:00:00Z',
      durationMin: 60,
      tags: [],
      title: '',
    },
    {
      id: 'v2',
      hostId: 'fubuki',
      startedAt: '2025-01-03T12:00:00Z',
      durationMin: 60,
      tags: [],
      title: '',
    },
  ];
  const { html, errors } = await htmlOf('ja', 'hoshimachi-suisei', 'miko');
  expect(errors).toEqual([]);
  expect(html).toContain('星街すいせい');
  expect(html).toContain('さくらみこ');
  expect(html).toMatch(/一緒に出た企画<span[^>]*>2<\/span>回/);
  expect(html).toContain('data-testid="pair-row-v1"');
  expect(html).toContain('さくらみこの配信');
  // Both talents' page colours make the background.
  expect(html).toContain('linear-gradient(135deg in oklab');
  expect(reads).toEqual([['hoshimachi-suisei', 'miko', null, 1]]);
});

it('shows the other order as it is: the first id first, with the same streams', async () => {
  data.facts = [
    {
      id: 'v1',
      hostId: 'miko',
      startedAt: '2026-09-02T12:00:00Z',
      durationMin: 60,
      tags: [],
      title: '',
    },
    {
      id: 'v2',
      hostId: 'hoshimachi-suisei',
      startedAt: '2025-01-03T12:00:00Z',
      durationMin: 60,
      tags: [],
      title: '',
    },
  ];
  const { html, errors } = await htmlOf('ja', 'miko', 'hoshimachi-suisei', { host: 'miko' });
  expect(errors).toEqual([]);
  expect(navigation.permanentRedirect).not.toHaveBeenCalled();
  // さくらみこ first: the way back is to her, and her name comes before 星街すいせい.
  expect(html).toMatch(/data-testid="pair-back"[^>]*href="\/ja\/talents\/miko"/);
  expect(html.indexOf('data-testid="pair-name-miko"')).toBeLessThan(
    html.indexOf('data-testid="pair-name-hoshimachi-suisei"'),
  );
  expect(html).toContain('href="/ja/talents/miko/with/hoshimachi-suisei?host=hoshimachi-suisei"');
  // `?host=miko` is the first person's own streams.
  expect(html).toContain('data-testid="pair-row-v1"');
  expect(html).not.toContain('data-testid="pair-row-v2"');
  expect(reads).toEqual([['miko', 'hoshimachi-suisei', 'first', 1]]);
});

it('names the code-unit order as the canonical URL, from either order', async () => {
  for (const [talentId, partnerId] of [
    ['miko', 'hoshimachi-suisei'],
    ['hoshimachi-suisei', 'miko'],
  ]) {
    const metadata = await generateMetadata({
      params: Promise.resolve({ lang: 'ja', talentId, partnerId }),
      searchParams: Promise.resolve({}),
    });
    expect(metadata.alternates?.canonical).toBe('/ja/talents/hoshimachi-suisei/with/miko');
    expect(metadata.alternates?.languages).toMatchObject({
      en: '/en/talents/hoshimachi-suisei/with/miko',
    });
  }
});

it.each([
  ['an unknown id', 'hoshimachi-suisei', 'nobody'],
  ['an unknown first id', 'nobody', 'miko'],
  ['the same id twice', 'miko', 'miko'],
  ['an id that cannot be decoded', '%E0%A4%A', 'miko'],
])('is not found for %s, before anything streams', async (_, talentId, partnerId) => {
  // The page itself throws, not a part of it under `<Suspense>`: only then is the
  // status a real 404 (#284).
  await expect(
    TalentPairPage({
      params: Promise.resolve({ lang: 'en', talentId, partnerId }),
      searchParams: Promise.resolve({}),
    }),
  ).rejects.toThrow('NEXT_NOT_FOUND');
  expect(navigation.notFound).toHaveBeenCalled();
  expect(reads).toEqual([]);
});

it('checks a known pair without reading its streams', async () => {
  await expect(
    TalentPairPage({
      params: Promise.resolve({ lang: 'en', talentId: 'hoshimachi-suisei', partnerId: 'miko' }),
      searchParams: Promise.resolve({}),
    }),
  ).resolves.toBeTruthy();
  expect(navigation.notFound).not.toHaveBeenCalled();
  expect(reads).toEqual([]);
});

it('says so, with both pages, when the two were never in a stream together', async () => {
  const { html } = await htmlOf('ja', 'hoshimachi-suisei', 'miko');
  expect(html).toContain('取り込んだ動画には、2人が一緒に出た動画はありません');
  // Only as far as the import goes, and it says how far that is.
  expect(html).toMatch(
    /data-testid="pair-empty-imported"[^>]*>動画は2026年10月25日まで取り込み済みです。/,
  );
  expect(html).toContain('href="/ja/talents/miko"');
  expect(html).not.toContain('data-testid="pair-count"');
});

it("colours each name on its own when one colour can't be used, never with the raw colour", async () => {
  data.talents = TALENTS.map((talent) =>
    talent.id === 'miko' ? { ...talent, color: 'pink' } : talent,
  );
  const suisei = TALENTS.find((talent) => talent.id === 'hoshimachi-suisei');
  const { html } = await htmlOf('ja', 'hoshimachi-suisei', 'miko');
  const nameColor = talentNameColor(suisei?.color ?? '');
  expect(html).toMatch(
    new RegExp(`style="color:${nameColor}"[^>]*data-testid="pair-name-hoshimachi-suisei"`),
  );
  // The site's text colour: no colour of her own.
  expect(html).toMatch(/<a [^>]*data-testid="pair-name-miko"/);
  expect(html).not.toMatch(/style="[^"]*"[^>]*data-testid="pair-name-miko"/);
  expect(html).not.toContain('pink');
});

it('shows every stream when the filter asked for has none', async () => {
  data.facts = [
    {
      id: 'v1',
      hostId: 'miko',
      startedAt: '2026-09-02T12:00:00Z',
      durationMin: 60,
      tags: [],
      title: '',
    },
  ];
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

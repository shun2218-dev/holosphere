// @vitest-environment node
import { renderToReadableStream } from 'react-dom/server.edge';
import { afterEach, expect, it, vi } from 'vitest';

import { TALENTS } from '@/data/hololive';
import { buildPairData } from '@/domain/talent/pair-summary';
import type { PairStreamFact, TalentPair } from '@/domain/talent/talent-pair';
import { talentNameColor } from '@/domain/talent/talent-theme';
import type { Talent } from '@/domain/types';

import NotFound from '../../../../not-found';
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
const reads = vi.hoisted(() => [] as [string, string][]);

// A small stand-in for the database read, built from the same domain function.
vi.mock('@/db/queries', () => ({
  getTalents: async () => data.talents ?? TALENTS,
  getLatestStreamDate: async () => '2026-10-25T12:00:00Z',
  getTalentPairData: async (pair: TalentPair) => {
    reads.push([pair.first, pair.second]);
    return buildPairData(data.facts, pair);
  },
}));

afterEach(() => {
  data.facts = [];
  data.talents = null;
  reads.length = 0;
  vi.clearAllMocks();
});

const fact = (
  id: string,
  hostId: string,
  startedAt: string,
  views: number | null = null,
): PairStreamFact => ({ id, hostId, startedAt, durationMin: 60, tags: [], title: '', views });

/** Four collabs a day or more apart: not a small pair, so it sorts and filters. */
const FOUR = [
  fact('v1', 'miko', '2026-09-02T12:00:00Z', 10),
  fact('v2', 'hoshimachi-suisei', '2025-01-03T12:00:00Z', 500),
  fact('v3', 'miko', '2024-05-03T12:00:00Z', 30),
  fact('v4', 'towa', '2023-05-03T12:00:00Z', 20),
];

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

it('shows both names, the count and the collabs, as the plain list for two', async () => {
  data.facts = [
    fact('v1', 'miko', '2026-09-02T12:00:00Z'),
    fact('v2', 'fubuki', '2025-01-03T12:00:00Z'),
  ];
  const { html, errors } = await htmlOf('ja', 'hoshimachi-suisei', 'miko', { sort: 'oldest' });
  expect(errors).toEqual([]);
  expect(html).toContain('星街すいせい');
  expect(html).toContain('さくらみこ');
  expect(html).toMatch(/一緒に出た企画<span[^>]*>2<\/span>回/);
  expect(html).toContain('さくらみこの配信');
  // Someone else's channel, by name (HP-small-sp).
  expect(html).toContain('白上フブキの配信');
  // Small: newest first whatever the URL asks, no sort or filter.
  expect(html.indexOf('data-testid="pair-row-v1"')).toBeLessThan(
    html.indexOf('data-testid="pair-row-v2"'),
  );
  expect(html).not.toContain('data-testid="pair-sort"');
  expect(html).not.toContain('data-testid="pair-filter"');
  expect(html).toContain('data-testid="pair-first-day"');
  // Both talents' page colours make the background.
  expect(html).toContain('linear-gradient(135deg in oklab');
  expect(reads).toEqual([['hoshimachi-suisei', 'miko']]);
});

it('shows the other order as it is: the first id first, with the same collabs', async () => {
  data.facts = FOUR;
  const { html, errors } = await htmlOf('ja', 'miko', 'hoshimachi-suisei', { host: 'miko' });
  expect(errors).toEqual([]);
  expect(navigation.permanentRedirect).not.toHaveBeenCalled();
  // さくらみこ's name comes first. The trail is the same in both orders (#701).
  const trail = html.match(/<nav[^>]*data-testid="breadcrumb".*?<\/nav>/)?.[0];
  expect(trail).toContain('href="/ja/talents/hoshimachi-suisei"');
  expect(trail).toContain('星街すいせいとさくらみこ</span>');
  expect(html.indexOf('data-testid="pair-name-miko"')).toBeLessThan(
    html.indexOf('data-testid="pair-name-hoshimachi-suisei"'),
  );
  expect(html).toContain('href="/ja/talents/miko/with/hoshimachi-suisei?host=hoshimachi-suisei"');
  // `?host=miko` is the first person's own streams.
  expect(html).toContain('data-testid="pair-row-v1"');
  expect(html).toContain('data-testid="pair-row-v3"');
  expect(html).not.toContain('data-testid="pair-row-v2"');
  expect(reads).toEqual([['miko', 'hoshimachi-suisei']]);
});

it('sorts by the URL, and keeps the sort in the filter links', async () => {
  data.facts = FOUR;
  const { html } = await htmlOf('ja', 'hoshimachi-suisei', 'miko', { sort: 'views' });
  const order = ['v2', 'v3', 'v4', 'v1'].map((id) => html.indexOf(`data-testid="pair-row-${id}"`));
  expect(order).toEqual([...order].sort((a, b) => a - b));
  expect(html).toContain('href="/ja/talents/hoshimachi-suisei/with/miko?host=miko&amp;sort=views"');
  expect(html).toMatch(/aria-current="true"[^>]*data-testid="pair-sort-views"/);
  // The most watched, and someone else's channel in their name and colour.
  expect(html).toContain('data-testid="pair-most-watched"');
  const towa = TALENTS.find((talent) => talent.id === 'towa');
  expect(html).toMatch(
    new RegExp(`style="color:${talentNameColor(towa?.color ?? '')}"[^>]*>常闇トワの配信`),
  );
});

it('keeps every Short open when the list is sorted or filtered (#448)', async () => {
  const shorts = Array.from({ length: 7 }, (_, i) => ({
    ...fact(`short-${i}`, 'miko', `2026-0${i + 1}-10T12:00:00Z`),
    durationMin: 1,
  }));
  data.facts = [...FOUR, ...shorts];
  const { html } = await htmlOf('ja', 'hoshimachi-suisei', 'miko', { shorts: 'all' });
  // All seven, not the strip's six.
  expect(html).toContain('data-testid="pair-shorts-list"');
  for (const short of shorts) expect(html).toContain(`/shorts/${short.id}`);
  expect(html).toContain(
    'href="/ja/talents/hoshimachi-suisei/with/miko?sort=views&amp;shorts=all"',
  );
  expect(html).toContain('href="/ja/talents/hoshimachi-suisei/with/miko?host=miko&amp;shorts=all"');
  // With six or fewer there is nothing to keep open.
  data.facts = [...FOUR, ...shorts.slice(0, 6)];
  const few = await htmlOf('ja', 'hoshimachi-suisei', 'miko', { shorts: 'all' });
  expect(few.html).toContain('href="/ja/talents/hoshimachi-suisei/with/miko?sort=views"');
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
  // The page itself is the not-found view, not a part of it under `<Suspense>`, and the
  // metadata calls `notFound()`: together they make a real 404 (#284, `missing/page.tsx`).
  const props = {
    params: Promise.resolve({ lang: 'en', talentId, partnerId }),
    searchParams: Promise.resolve({}),
  };
  expect(await TalentPairPage(props)).toEqual(<NotFound />);
  await expect(generateMetadata(props)).rejects.toThrow('NEXT_NOT_FOUND');
  expect(navigation.notFound).toHaveBeenCalled();
  expect(reads).toEqual([]);
});

it('checks a known pair without reading its streams', async () => {
  await expect(
    TalentPairPage({
      params: Promise.resolve({ lang: 'en', talentId: 'hoshimachi-suisei', partnerId: 'miko' }),
      searchParams: Promise.resolve({}),
    }),
  ).resolves.not.toEqual(<NotFound />);
  expect(navigation.notFound).not.toHaveBeenCalled();
  expect(reads).toEqual([]);
});

it('says so, with both pages, when the two were never in a stream together', async () => {
  const { html } = await htmlOf('ja', 'hoshimachi-suisei', 'miko');
  expect(html).toContain('取り込んだ動画には、2人が一緒に出た動画はありません');
  // Only as far as the import goes, and it says how far that is.
  expect(html).toMatch(
    /data-testid="pair-empty-imported"[^>]*>動画は2026年10月25日まで取り込み済み。/,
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

it('shows every collab when the filter asked for has none', async () => {
  data.facts = FOUR.map((one) => ({ ...one, hostId: 'miko' }));
  const { html } = await htmlOf('en', 'hoshimachi-suisei', 'miko', { host: 'others' });
  expect(reads).toEqual([['hoshimachi-suisei', 'miko']]);
  for (const id of ['v1', 'v2', 'v3', 'v4']) {
    expect(html).toContain(`data-testid="pair-row-${id}"`);
  }
  expect(html).toMatch(
    /data-testid="pair-filter-all"[^>]*aria-current="true"|aria-current="true"[^>]*data-testid="pair-filter-all"/,
  );
});

/** The sentence under their names (#445), as text. */
const pairSummaryOf = (html: string) =>
  /data-testid="pair-summary"[^>]*>([\s\S]*?)<\/p>/.exec(html)?.[1].replace(/<[^>]+>/g, '');

it('says when, how many and their busiest year, with the big number and the chart’s peak (#445)', async () => {
  data.facts = [...FOUR, fact('v5', 'miko', '2026-10-02T12:00:00Z', 5)];
  const { html } = await htmlOf('ja', 'miko', 'hoshimachi-suisei');
  const total = /一緒に出た企画<span[^>]*>([^<]+)<\/span>回/.exec(html)?.[1];
  const peak = /data-testid="pair-years-peak"[^>]*>([^<]+)</.exec(html)?.[1];
  expect(total).toBe('5');
  expect(peak).toBe('いちばん多いのは2026年の2回');
  expect(pairSummaryOf(html)).toBe(
    `さくらみこと星街すいせいは、2023年5月から2026年10月までに、${total}回同じ企画に出ています。いちばん多かったのは2026年の2回です。`,
  );
  // The period moved to the sentence, out of the note.
  expect(/data-testid="pair-count-note"[^>]*>([^<]*)</.exec(html)?.[1]).not.toContain('から');
});

it('says it in English, with no busiest year for one year, and nothing without a collab (#445)', async () => {
  data.facts = [fact('v1', 'miko', '2026-09-02T12:00:00Z')];
  const { html } = await htmlOf('en', 'miko', 'hoshimachi-suisei');
  expect(pairSummaryOf(html)).toBe(
    'Sakura Miko and Hoshimachi Suisei were in 1 collab together in September 2026.',
  );
  data.facts = [];
  const empty = await htmlOf('ja', 'miko', 'hoshimachi-suisei');
  expect(empty.html).not.toContain('data-testid="pair-summary"');
});

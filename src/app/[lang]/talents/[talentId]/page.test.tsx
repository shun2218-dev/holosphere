// @vitest-environment node
import { renderToReadableStream } from 'react-dom/server.edge';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { TALENTS } from '@/data/hololive';
import type { TalentMilestone } from '@/db/mappers';
import type { MomentVideo } from '@/domain/talent/moments';
import { buildTalentProfile } from '@/domain/talent/talent-profile';
import type { Stream } from '@/domain/types';

import TalentPage from './page';

vi.mock('server-only', () => ({}));
// Outside Next there is no request to wait for.
vi.mock('next/server', () => ({ connection: async () => {} }));

const data = vi.hoisted(() => ({
  streams: [] as Stream[],
  milestones: [] as TalentMilestone[],
  momentVideos: [] as MomentVideo[],
  /** When the sweep last measured their videos; null for a rollup written before #393. */
  measuredAt: null as string | null,
}));

// No videos unless a test adds some: only the top of the page and the empty state.
vi.mock('@/db/queries', async () => {
  const mappers = await import('@/db/mappers');
  return {
    getTalents: async () => TALENTS,
    getTalentPageData: async (talentId: string) => {
      const talent = TALENTS.find(({ id }) => id === talentId);
      return talent
        ? { profile: buildTalentProfile(talent, TALENTS, data.streams), direction: null }
        : null;
    },
    getTalentMusic: async () => ({ art: [], top: [], originals: [], songsFilter: null }),
    getTalentRecentStreams: async () => [],
    // No growth points yet, but a metrics sweep has run.
    getTalentGrowth: async () => ({
      ...mappers.toTalentGrowth(null),
      latestCapturedAt: '2026-12-02T03:00:00Z',
      measuredAt: data.measuredAt,
    }),
    getLatestStreamDate: async () => '2026-10-25T12:00:00Z',
    getTalentReplay: async () => mappers.toTalentReplay(null),
    getTalentMilestones: async () => data.milestones,
    getTalentMomentVideos: async () => data.momentVideos,
    getTalentTopVideos: async () => [],
    getDevotionIndex: async () => mappers.toDevotionIndex(null),
  };
});

beforeEach(() => {
  // 0:30 on 3 December in Japan, still 2 December in UTC (#309).
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-02T15:30:00Z'));
});

afterEach(() => {
  vi.useRealTimers();
  data.streams = [];
  data.milestones = [];
  data.momentVideos = [];
  data.measuredAt = null;
});

/** The page's HTML, without React's comments between pieces of text. */
const htmlOf = async (lang: string, talentId: string) => {
  const html = await renderToReadableStream(
    <TalentPage params={Promise.resolve({ lang, talentId })} searchParams={Promise.resolve({})} />,
  );
  await html.allReady;
  const text = await new Response(html).text();
  expect(text).toContain('data-testid="talent-hero"');
  return text.replaceAll('<!-- -->', '');
};

/** The PC summary's 「ほかの人の配信への出演」 number. */
const guestSpotsOf = (html: string) =>
  /ほかの人の配信への出演<\/dt><dd[^>]*>([^<]*)</.exec(html)?.[1];

/** The penlight line with normal spaces, or undefined when there is none. */
const penlightOf = async (lang: string, talentId: string) => {
  const text = await htmlOf(lang, talentId);
  return /data-testid="talent-penlight"[^>]*>([^<]*)</.exec(text)?.[1].replaceAll(' ', ' ');
};

it.each([
  ['ja', 'irys', '公式ペンライト: ピンク（hololive 7th fes.）'],
  ['en', 'irys', 'Official penlight: Pink (hololive 7th fes.)'],
  ['ja', 'nanashi-mumei', '公式ペンライト: ライトグリーン（hololive 6th fes.）'],
  ['en', 'minato-aqua', 'Official penlight: Light pink (hololive 5th fes.)'],
])('/%s/talents/%s shows the colour with the fes. it is from', async (lang, id, line) => {
  expect(await penlightOf(lang, id)).toBe(line);
});

it.each([
  ['ja', 'kiryu-coco'],
  ['en', 'tsukumo-sana'],
  ['ja', 'achichi-mela'],
])('/%s/talents/%s has no line, because there is no entry', async (lang, id) => {
  expect(await penlightOf(lang, id)).toBeUndefined();
});

it.each([
  ['ja', 'achichi-mela', 'アソビ★まわり隊！<br/>2026年9月24日デビュー'],
  ['en', 'hyakuto-kyoko', 'ASOBI★MAWARI-TAI!<br/>Debuted September 25, 2026'],
])("/%s/talents/%s works without videos, with the unit's name in that language", async (lang, id, facts) => {
  expect(await htmlOf(lang, id)).toContain(facts);
});

it.each([
  ['ja', 'hoshimachi-suisei', '>次のお祝い　誕生日とデビュー9周年、3月22日（あと109日）<'],
  ['ja', 'achichi-mela', '>次のお祝い　誕生日、4月16日（あと134日）<'],
  ['en', 'hyakuto-kyoko', '>Next celebration: birthday, May 8 in Japan (in 156 days)<'],
])('/%s/talents/%s counts the days to the next celebration from today in Japan', async (lang, id, line) => {
  expect(await htmlOf(lang, id)).toContain(line);
});

it('keeps the first HTML in Japan time: the viewer’s time is only room on /en, none on /ja (#431)', async () => {
  const en = await htmlOf('en', 'hyakuto-kyoko');
  // Empty, with room only under the head script's attribute (a viewer with another clock).
  expect(en).toContain(
    '<span class="text-accent hidden viewer-other:block viewer-other:min-h-[2lh] md:viewer-other:min-h-[1lh]" data-testid="talent-celebration-local"></span>',
  );
  expect(en).not.toContain('your time');
  expect(await htmlOf('ja', 'achichi-mela')).not.toContain('talent-celebration-local');
});

it('has no next celebration for someone who ended their activities', async () => {
  const html = await htmlOf('ja', 'minato-aqua');
  expect(html).not.toContain('data-testid="talent-celebration"');
});

it.each([
  [
    'ja',
    'achichi-mela',
    '動画はまだ集計していません',
    'このサイトは今、2026年10月25日までの動画を取り込んでいます。Achichi Melaの歌や配信は、次の取り込みから出ます。',
  ],
  [
    'en',
    'hyakuto-kyoko',
    'No videos counted yet',
    'This site has imported videos up to October 25, 2026. Hyakuto Kyoko&#x27;s songs and streams will appear after the next import.',
  ],
])('/%s/talents/%s says no videos are counted yet, instead of zeros', async (lang, id, heading, body) => {
  // The fake query doesn't translate names.
  const html = await htmlOf(lang, id);
  expect(html).toContain(`>${heading}<`);
  expect(html).toContain(`>${body}<`);
  expect(html).not.toContain('data-testid="talent-toc"');
  expect(html).not.toContain('data-testid="talent-summary"');
  expect(html).not.toContain('data-testid="talent-stat-row"');
});

it("lists the others in the unit, and the talent's YouTube channel", async () => {
  const html = await htmlOf('ja', 'achichi-mela');
  for (const mate of ['sorashina-sopia', 'hyakuto-kyoko', 'suzuna-tsuzuri']) {
    expect(html).toContain(`data-testid="talent-mate-${mate}"`);
  }
  expect(html).not.toContain('data-testid="talent-mate-achichi-mela"');
  expect(html).toContain('data-testid="talent-hero-portrait"');
  expect(html).toMatch(
    /href="https:\/\/www\.youtube\.com\/channel\/UC8eitCE9Z6EwUCs-VUi1blg"[^>]*data-testid="talent-channel-link"/,
  );
});

it('gives a talent with videos the table of contents, the summary and the numbers', async () => {
  const host = 'hoshimachi-suisei';
  data.streams = [
    {
      id: 'v1',
      title: 'Minecraft',
      hostId: host,
      participantIds: [host, 'miko'],
      startedAt: '2026-10-20T12:00:00Z',
      durationMin: 120,
      kind: 'collab',
      tags: ['Minecraft'],
    },
  ];
  const html = await htmlOf('ja', host);
  expect(html).toContain('data-testid="talent-toc"');
  // Only the sections with content, linked by id.
  for (const id of ['views', 'moments', 'games', 'collab']) {
    expect(html).toContain(`href="#${id}"`);
    expect(html).toContain(`id="${id}"`);
  }
  for (const id of ['songs', 'recent', 'direction']) {
    expect(html).not.toContain(`href="#${id}"`);
  }
  expect(html).toContain('data-testid="summary-collaborator-miko"');
  // Her own stream, with a guest, isn't an appearance in someone else's.
  expect(guestSpotsOf(html)).toBe('0');
  expect(html).toContain('data-testid="talent-stat-row"');
  // The views section shows its own empty state; the number is a dash for now.
  expect(html).toContain('href="#views"');
  expect(html).toContain('>90日間の再生<');
  expect(html).toContain('>動画は2026年10月25日まで取り込み済み<br/>再生数は2026年12月2日に更新<');
  expect(html).toContain('>動画は2026年10月25日まで取り込み済み・再生数は2026年12月2日に更新<');
  // The old boxes and the calendar are gone.
  expect(html).not.toContain('data-testid="stat-');
  expect(html).not.toContain('data-testid="talent-empty"');
});

it('dates the views by when the sweep last measured them, not by the last change (#393)', async () => {
  const host = 'hoshimachi-suisei';
  data.streams = [
    {
      id: 'v1',
      title: 'Minecraft',
      hostId: host,
      participantIds: [host],
      startedAt: '2026-10-20T12:00:00Z',
      durationMin: 120,
      kind: 'solo',
      tags: ['Minecraft'],
    },
  ];
  // Nothing changed after 2 December, but the sweep measured them on 3 December (Japan).
  data.measuredAt = '2026-12-03T00:10:00Z';
  const html = await htmlOf('ja', host);

  expect(html).toContain('再生数は2026年12月3日に更新');
  expect(html).not.toContain('再生数は2026年12月2日に更新');
});

it("gives someone who has only appeared in others' streams the normal page, not the empty state", async () => {
  data.streams = [
    {
      id: 'v2',
      title: 'Collab',
      hostId: 'hyakuto-kyoko',
      participantIds: ['hyakuto-kyoko', 'achichi-mela'],
      startedAt: '2026-10-20T12:00:00Z',
      durationMin: 60,
      kind: 'collab',
      tags: [],
    },
  ];
  const html = await htmlOf('ja', 'achichi-mela');
  expect(html).not.toContain('data-testid="talent-empty"');
  expect(html).toContain('data-testid="talent-summary"');
  expect(html).toContain('href="#collab"');
  expect(html).toContain('data-testid="summary-collaborator-hyakuto-kyoko"');
  expect(guestSpotsOf(html)).toBe('1');
  // No videos of her own: no sections about them.
  expect(html).not.toContain('href="#moments"');
  expect(html).not.toContain('href="#views"');
});

it('keeps the empty state when other talents have streams she is not on', async () => {
  // Someone else's stream without her: still nothing of hers.
  data.streams = [
    {
      id: 'v3',
      title: 'Solo',
      hostId: 'hyakuto-kyoko',
      participantIds: ['hyakuto-kyoko'],
      startedAt: '2026-10-20T12:00:00Z',
      durationMin: 60,
      kind: 'solo',
      tags: [],
    },
  ];
  expect(await htmlOf('ja', 'achichi-mela')).toContain('data-testid="talent-empty"');
});

/**
 * What a section's Suspense boundary streamed in. React writes the fallback inside the
 * section with a `B:<n>` marker and sends the content later in `<div hidden id="S:<n>">`.
 */
const streamedInto = (html: string, sectionId: string) => {
  const section = new RegExp(`<section id="${sectionId}"[^>]*>(.*?)</section>`, 's').exec(
    html,
  )?.[1];
  const boundary = section && /<template id="B:(\d+)">/.exec(section)?.[1];
  if (!boundary) return section;
  return new RegExp(`<div hidden(?:="")? id="S:${boundary}">(.*?)</div><script>`, 's').exec(
    html,
  )?.[1];
};

const suiseiStream: Stream = {
  id: 'v1',
  title: 'Minecraft',
  hostId: 'hoshimachi-suisei',
  participantIds: ['hoshimachi-suisei'],
  startedAt: '2026-10-20T12:00:00Z',
  durationMin: 120,
  kind: 'solo',
  tags: ['Minecraft'],
};

it('streams the moments list into its section, with one line when there is nothing', async () => {
  data.streams = [suiseiStream];
  const html = await htmlOf('ja', 'hoshimachi-suisei');
  const moments = streamedInto(html, 'moments');
  expect(moments).toContain('data-testid="talent-moments"');
  expect(moments).toContain('>盛り上がった動画<');
  expect(moments).toContain('data-testid="talent-moments-empty"');
  // The page's section owns the id; the list adds none of its own.
  expect(html.match(/id="moments"/g)).toHaveLength(1);
});

it('shows a record from the milestones, dated in Japan time, with a share button', async () => {
  data.streams = [suiseiStream];
  data.milestones = [
    {
      kind: 'most_viewed_stream',
      label: 'Most-viewed stream',
      streamId: 'bibi',
      value: 190_000_000,
      achievedAt: '2024-03-21T15:30:00Z',
      computedAt: '2026-12-01T00:00:00Z',
    },
  ];
  data.momentVideos = [
    {
      id: 'bibi',
      title: 'ビビデバ / 星街すいせい(official)',
      startedAt: '2024-03-21T15:30:00Z',
      durationMin: 3,
      tags: ['original'],
    },
  ];
  const moments = streamedInto(await htmlOf('ja', 'hoshimachi-suisei'), 'moments');
  expect(moments).toContain('data-testid="moment-record:most_viewed_stream"');
  // 15:30 UTC on 21 March is 22 March in Japan.
  expect(moments).toContain('2024年3月22日・');
  expect(moments).toContain('1.9億回');
  expect(moments).toContain('aria-label="「ビビデバ / 星街すいせい(official)」の記録を共有"');
});

/** What the page itself does with an id, before anything under `<Suspense>` runs. */
const pageFor = (talentId: string) =>
  TalentPage({
    params: Promise.resolve({ lang: 'en', talentId }),
    searchParams: Promise.resolve({}),
  });

// The page itself throws, not a part of it under `<Suspense>`: only then is the
// status a real 404 (#284).
it.each([
  'no-such-talent',
  // The real id is `pekora`.
  'usada-pekora',
])('/en/talents/%s is not found before anything streams', async (talentId) => {
  await expect(pageFor(talentId)).rejects.toMatchObject({
    digest: 'NEXT_HTTP_ERROR_FALLBACK;404',
  });
});

it('checks a known id without waiting for the rest of the page', async () => {
  await expect(pageFor('pekora')).resolves.toBeTruthy();
});

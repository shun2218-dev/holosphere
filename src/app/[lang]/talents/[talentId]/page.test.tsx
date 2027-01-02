// @vitest-environment node
import { renderToReadableStream } from 'react-dom/server.edge';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { TALENTS } from '@/data/hololive';
import { isOwnVideo } from '@/data/shared-channel';
import type { TalentMilestone } from '@/db/mappers';
import type { TalentDirection } from '@/domain/talent/direction';
import type { GrowthPoint } from '@/domain/talent/growth';
import type { MomentVideo } from '@/domain/talent/moments';
import { buildTalentGames } from '@/domain/talent/talent-games';
import { buildTalentProfile } from '@/domain/talent/talent-profile';
import type { Stream } from '@/domain/types';
import type { MusicVideo } from '@/domain/video/music';

import NotFound from '../../not-found';
import TalentPage, { generateMetadata } from './page';

vi.mock('server-only', () => ({}));
// Outside Next there is no request to wait for.
vi.mock('next/server', () => ({ connection: async () => {} }));

const data = vi.hoisted(() => ({
  streams: [] as Stream[],
  milestones: [] as TalentMilestone[],
  momentVideos: [] as MomentVideo[],
  /** When the sweep last measured their videos; null for a rollup written before #393. */
  measuredAt: null as string | null,
  /** Their karaoke streams outside the music slice (#427). */
  karaoke: [] as MusicVideo[],
  /** Their videos in the music slice (`getTalentMusic` picks from these). */
  music: [] as MusicVideo[],
  /** The growth rollup's points. */
  points: [] as GrowthPoint[],
  /** The rollup's latest reading. */
  latestCapturedAt: '2026-12-02T03:00:00Z',
  /** An id the cached roster doesn't have yet, though the talent's own data does. */
  notYetOnRoster: null as string | null,
  /** 配信の傾向; null leaves the section out. */
  direction: null as TalentDirection | null,
}));

// No videos unless a test adds some: only the top of the page and the empty state.
vi.mock('@/db/queries', async () => {
  const mappers = await import('@/db/mappers');
  return {
    getTalents: async () => TALENTS.filter(({ id }) => id !== data.notYetOnRoster),
    getTalentPageData: async (talentId: string) => {
      const talent = TALENTS.find(({ id }) => id === talentId);
      return talent
        ? {
            profile: buildTalentProfile(talent, TALENTS, data.streams),
            direction: data.direction,
            games: buildTalentGames(data.streams.filter((stream) => isOwnVideo(stream, talentId))),
          }
        : null;
    },
    // The real picking, over the videos a test gives.
    getTalentMusic: async (talentId: string) => {
      const { buildMusicHighlights } = await import('@/domain/talent/music-highlights');
      return { ...buildMusicHighlights(data.music, talentId), art: [] };
    },
    getTalentKaraokeVideos: async () => data.karaoke,
    // The rollup is empty right after the migration (#432).
    getTalentSongGains: async () => ({}),
    getTalentRecentStreams: async () => [],
    // No growth points yet, but a metrics sweep has run.
    getTalentGrowth: async () => ({
      ...mappers.toTalentGrowth(null),
      latestCapturedAt: data.latestCapturedAt,
      measuredAt: data.measuredAt,
      points: data.points,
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
  data.karaoke = [];
  data.music = [];
  data.points = [];
  data.latestCapturedAt = '2026-12-02T03:00:00Z';
  data.direction = null;
  data.notYetOnRoster = null;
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

/** The PC summary's 「ほかの人の配信・動画への出演」 number. */
const guestSpotsOf = (html: string) =>
  /ほかの人の配信・動画への出演<\/dt><dd[^>]*>([^<]*)</.exec(html)?.[1];

/** The penlight line with normal spaces, or undefined when there is none. */
const penlightOf = async (lang: string, talentId: string) => {
  const text = await htmlOf(lang, talentId);
  return /data-testid="talent-penlight"[^>]*>([^<]*)</.exec(text)?.[1].replaceAll(' ', ' ');
};

it.each([
  ['ja', 'irys', '公式ペンライト：ピンク（hololive 7th fes.）'],
  ['en', 'irys', 'Official penlight: Pink (hololive 7th fes.)'],
  ['ja', 'nanashi-mumei', '公式ペンライト：ライトグリーン（hololive 6th fes.）'],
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

/** The sentence under the name (#445), as text. */
const introOf = (html: string) =>
  /data-testid="talent-intro"[^>]*>([\s\S]*?)<\/p>/.exec(html)?.[1].replace(/<[^>]+>/g, '');

it.each([
  [
    'ja',
    'achichi-mela',
    'Achichi Melaは、hololive JP のアソビ★まわり隊！のタレントで、2026年9月24日にデビューしました。',
  ],
  [
    'en',
    'hyakuto-kyoko',
    'Hyakuto Kyoko is a member of hololive JP’s ASOBI★MAWARI-TAI! who debuted on September 25, 2026.',
  ],
])("/%s/talents/%s works without videos, with the unit's name in that language", async (lang, id, intro) => {
  // No videos, no partner: only who they are.
  expect(introOf(await htmlOf(lang, id))).toBe(intro);
});

/** One collab with Miko, and 配信の傾向 up to 2026: games first, then song and dance. */
const withDirection = (host: string, music: number) => {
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
  data.direction = {
    years: [2024, 2025, 2026],
    latestAt: '2026-10-20T12:00:00Z',
    rows: [
      { group: 'music', shares: [30, 32, music], max: 34 },
      { group: 'game', shares: [40, 41, 42.64], max: 42.64 },
      { group: 'chatting', shares: [20, 18, 12], max: 20 },
    ],
    highest: null,
  };
};

it('says what they stream most and who with, with the numbers the page shows (#445)', async () => {
  withDirection('hoshimachi-suisei', 34);
  const html = await htmlOf('ja', 'hoshimachi-suisei');
  const intro = introOf(html) ?? '';
  // The chart's own figures for the year it shows…
  const shareOf = (group: string) =>
    new RegExp(
      `data-testid="direction-${group}"[\\s\\S]*?tracking-\\[-0\\.04em\\][^>]*>([\\d.]+)<`,
    ).exec(html)?.[1];
  expect(shareOf('game')).toBe('42.6');
  expect(shareOf('music')).toBe('34.0');
  // …and the first of よく一緒に配信する相手.
  const count = /data-testid="summary-collaborator-miko"[\s\S]*?tabular-nums">([^<]+)</.exec(
    html,
  )?.[1];
  expect(count).toBe('1回');
  expect(intro).toBe(
    `Hoshimachi Suiseiは、hololive JP の0期生のタレントで、2018年3月22日にデビューしました。2026年の動画はゲーム（${shareOf('game')}%）と歌と踊り（${shareOf('music')}%）が多く、よく一緒に配信してきたのはSakura Miko（${count}）です。`,
  );
});

it('names one kind when the second is under 15%, in English too (#445)', async () => {
  withDirection('hoshimachi-suisei', 14.9);
  const intro = introOf(await htmlOf('en', 'hoshimachi-suisei'));
  expect(intro).toBe(
    'Hoshimachi Suisei is a member of hololive JP’s Gen 0 who debuted on March 22, 2018. The largest share of their videos in 2026 is games (42.6%), and they have streamed most often with Sakura Miko (1 collab).',
  );
});

it('says 「デビューしてからの」 for someone who debuted in the chart’s year (#445)', async () => {
  withDirection('achichi-mela', 34);
  expect(introOf(await htmlOf('ja', 'achichi-mela'))).toContain(
    'デビューしてからの動画はゲーム（42.6%）と歌と踊り（34.0%）が多く',
  );
});

it.each([
  ['ja', 'hoshimachi-suisei', '>次の記念日　誕生日とデビュー9周年、3月22日（あと109日）<'],
  ['ja', 'achichi-mela', '>次の記念日　誕生日、4月16日（あと134日）<'],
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
    'このサイトは現在、2026年10月25日までの動画を取り込んでいます。Achichi Melaの歌や配信は、次の取り込みから表示されます。',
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

it('links to their X accounts, and tells search engines about them', async () => {
  const withSub = await htmlOf('ja', 'fubuki');
  expect(withSub).toContain('href="https://x.com/shirakamifubuki"');
  expect(withSub).toContain('href="https://x.com/fubuchandayo"');
  expect(withSub).toContain('>サブ<');
  expect(withSub).toMatch(
    /"sameAs":\[[^\]]*"https:\/\/x\.com\/shirakamifubuki","https:\/\/x\.com\/fubuchandayo"\]/,
  );
  expect(await htmlOf('en', 'fubuki')).toContain('>Sub<');
  const mainOnly = await htmlOf('en', 'achichi-mela');
  expect(mainOnly).toContain('href="https://x.com/achichi_mela"');
  expect(mainOnly.match(/href="https:\/\/x\.com\//g)).toHaveLength(1);
  expect(mainOnly).not.toContain('>Sub<');
  // Two people's account: a link on both pages, but it isn't either one's identity.
  const shared = await htmlOf('ja', 'mococo-abyssgard');
  expect(shared).toContain('href="https://x.com/fuwamoco_en"');
  expect(shared).not.toContain('"sameAs"');
});

/** The sections on the page, in order. The table of contents must link to just these. */
const sectionsOf = (html: string) => {
  const sections = [...html.matchAll(/data-testid="talent-section-([^"]+)"/g)].map(([, id]) => id);
  const links = [...html.matchAll(/data-testid="talent-toc-([^"]+)"/g)].map(([, id]) => id);
  expect(links).toEqual(sections);
  return sections;
};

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
  // Every section about their own videos, linked by id, and the empty ones say so (#529).
  // Only 「最近の動画」 needs videos: this test gives it none.
  expect(sectionsOf(html)).toEqual([
    'songs',
    'lives',
    'views',
    'moments',
    'direction',
    'games',
    'collab',
  ]);
  expect(html).toContain(
    '>歌ってみた・オリジナル曲・歌枠の動画は、Shorts を除いてまだありません。<',
  );
  expect(html).toContain('>動画の内訳<');
  expect(html).toContain('>動画が10本以上の年がまだないため、内訳を表示できません。<');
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
  expect(sectionsOf(html)).toEqual(['collab']);
  // Her channel may only be missing here, so nothing says that she has no videos (#529).
  expect(html).not.toMatch(/data-testid="[^"]*-empty"/);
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

it.each([
  ['ja', '120万回再生'],
  ['en', '1.2M views'],
] as const)('sends the language and the count to the /%s share card (#531)', async (lang, value) => {
  data.milestones = [
    {
      kind: 'most_viewed_stream',
      label: 'Most-viewed stream',
      streamId: 'bibi',
      value: 1_200_000,
      achievedAt: '2024-03-21T15:30:00Z',
      computedAt: '2026-12-01T00:00:00Z',
    },
  ];
  const { openGraph } = await generateMetadata({
    params: Promise.resolve({ lang, talentId: 'hoshimachi-suisei' }),
    searchParams: Promise.resolve({}),
  });
  const [image] = [openGraph?.images ?? []].flat();
  const url = new URL(
    String(image && typeof image === 'object' && 'url' in image ? image.url : image),
    'https://example.com',
  );
  expect(url.pathname).toBe('/api/og/milestone');
  expect(url.searchParams.get('lang')).toBe(lang);
  expect(url.searchParams.get('value')).toBe(value);
});

/** What the page itself does with an id, before anything under `<Suspense>` runs. */
const pageFor = (talentId: string) =>
  TalentPage({
    params: Promise.resolve({ lang: 'en', talentId }),
    searchParams: Promise.resolve({}),
  });

// The page itself is the not-found view, not a part of it under `<Suspense>`, and the
// metadata calls `notFound()`: together they make a real 404 (#284, `missing/page.tsx`).
it.each([
  'no-such-talent',
  // The real id is `pekora`.
  'usada-pekora',
])('/en/talents/%s is not found before anything streams', async (talentId) => {
  expect(await pageFor(talentId)).toEqual(<NotFound />);
  await expect(
    generateMetadata({
      params: Promise.resolve({ lang: 'en', talentId }),
      searchParams: Promise.resolve({}),
    }),
  ).rejects.toMatchObject({ digest: 'NEXT_HTTP_ERROR_FALLBACK;404' });
});

// The roster and a talent's own data are cached apart. Right after someone is added, only
// one may know them: a not-found page with a 200 status would be the result.
it('is a 404 in the metadata too while the cached roster lacks a talent just added', async () => {
  data.notYetOnRoster = 'pekora';
  expect(await pageFor('pekora')).toEqual(<NotFound />);
  await expect(
    generateMetadata({
      params: Promise.resolve({ lang: 'en', talentId: 'pekora' }),
      searchParams: Promise.resolve({}),
    }),
  ).rejects.toMatchObject({ digest: 'NEXT_HTTP_ERROR_FALLBACK;404' });
});

it('checks a known id without waiting for the rest of the page', async () => {
  await expect(pageFor('pekora')).resolves.not.toEqual(<NotFound />);
});

/** A stream of her own, so she gets the normal page. */
const melaStream: Stream = {
  id: 'm1',
  title: 'PEAK',
  hostId: 'achichi-mela',
  participantIds: ['achichi-mela'],
  startedAt: '2026-11-30T12:00:00Z',
  durationMin: 150,
  kind: 'solo',
  tags: ['PEAK'],
};

const karaokeStream = (id: string, durationMin = 121): MusicVideo => ({
  id,
  title: '楽曲オタクのボカロ＆アニソン歌枠なのじゃ！【ホロライブ/熱千めら】',
  hostId: 'achichi-mela',
  participantIds: ['achichi-mela'],
  startedAt: '2026-11-30T11:00:00Z',
  durationMin,
  kind: 'solo',
  tags: ['singing_stream'],
  viewCount: 338_000,
  likeCount: null,
  commentCount: null,
});

it('takes someone who only sings in karaoke streams to them, on the page (#427)', async () => {
  data.streams = [melaStream];
  // A karaoke Short isn't counted: it is on the music page's Shorts.
  data.karaoke = [karaokeStream('k1'), karaokeStream('k2'), karaokeStream('short', 1)];
  const html = await htmlOf('ja', 'achichi-mela');

  expect(html).toMatch(/data-testid="talent-songs-link"[^>]*href="#songs">歌枠を見る（2本）</);
  expect(html).toContain('<section id="songs" aria-labelledby="karaoke-heading"');
  expect(html).toContain('>歌ってみた・オリジナル曲はまだありません。現在は歌枠で歌っています。<');
  expect(html).toContain('data-testid="talent-karaoke-k1"');
  expect(html).toContain('>歌枠・11月30日・2時間1分・33.8万回<');
  // A new tab, said like the hero's YouTube link.
  expect(html).toContain('<span class="sr-only">（新しいタブで開きます）</span></a>');
  expect(html).not.toContain('data-testid="talent-karaoke-short"');
});

it('shows 4 karaoke streams and links all of them on the music page (#427)', async () => {
  data.streams = [melaStream];
  data.karaoke = ['k1', 'k2', 'k3', 'k4', 'k5', 'k6'].map((id) => karaokeStream(id));
  const html = await htmlOf('ja', 'achichi-mela');
  expect(html).toContain('>歌枠を見る（6本）<');
  expect(html).not.toContain('data-testid="talent-karaoke-k5"');
  expect(html).toMatch(
    /data-testid="talent-karaoke-all"[^>]*href="\/ja\/talents\/achichi-mela\/music\?tab=karaoke">歌枠をすべて見る（6本）</,
  );
});

it('keeps the dash, with no promise, for someone with no videos of their own (#427)', async () => {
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
  expect(html).not.toContain('>集計中<');
  expect(html).not.toContain('data-testid="talent-stats-note"');
});

it('says when the songs are only Shorts, opening their Shorts tab (#427)', async () => {
  data.streams = [melaStream];
  data.music = [{ ...karaokeStream('cover-short', 1), tags: ['cover'] }];
  const html = await htmlOf('ja', 'achichi-mela');
  expect(html).toMatch(
    /data-testid="talent-songs-link"[^>]*href="\/ja\/talents\/achichi-mela\/music\?tab=shorts">歌った曲を見る（Shorts）</,
  );
  // No song to list: the 歌 section says so, and that Shorts don't count (#529).
  expect(html).toContain('<section id="songs" aria-labelledby="karaoke-heading"');
  expect(html).toContain(
    '>歌ってみた・オリジナル曲・歌枠の動画は、Shorts を除いてまだありません。<',
  );
  expect(html).not.toContain('data-testid="talent-karaoke-all"');
});

it('counts a karaoke Short as a sung Short, so it still gets a way in (#427)', async () => {
  data.streams = [melaStream];
  data.karaoke = [karaokeStream('karaoke-short', 1)];
  const html = await htmlOf('ja', 'achichi-mela');
  expect(html).toMatch(
    /data-testid="talent-songs-link"[^>]*href="\/ja\/talents\/achichi-mela\/music\?tab=shorts">歌った曲を見る（Shorts）</,
  );
});

it('treats a long cover as karaoke, as the music page does (#427)', async () => {
  data.streams = [melaStream];
  // 90 minutes, tagged a cover: on the music page's 歌枠 tab, not its songs.
  data.music = [{ ...karaokeStream('long-cover', 90), tags: ['cover'] }];
  data.karaoke = [karaokeStream('k1')];
  const html = await htmlOf('ja', 'achichi-mela');
  expect(html).toMatch(/data-testid="talent-songs-link"[^>]*href="#songs">歌枠を見る（2本）</);
  expect(html).toContain('data-testid="talent-karaoke-long-cover"');
  expect(html).toContain('data-testid="talent-karaoke-k1"');
  expect(html).toMatch(/data-testid="talent-karaoke-all"[^>]*>歌枠をすべて見る（2本）</);
});

it('says 集計中 and which day the chart has, in Japan time, instead of a dash (#427)', async () => {
  data.streams = [melaStream];
  // The only reading, 03:00 UTC on 2 December: 12:00 on 2 December in Japan.
  data.points = [
    { date: '2026-12-02', views: 3_000_000, likes: null, comments: null, viewVelocity: null },
  ];
  const html = await htmlOf('ja', 'achichi-mela');
  expect(html).toContain('>集計中<');
  expect(html).not.toMatch(/<dd[^>]*>—</);
  // Under the numbers, on a PC and on a phone.
  expect(html).toContain(
    'data-testid="talent-stats-note" class="-mt-3 text-muted text-xs leading-[1.8]">いま見られる再生数は2026年12月2日の分だけです。2日分の再生数がそろうと、増えた数を出します。<',
  );
  expect(html).toContain('data-testid="talent-stat-row-note"');
  const views = streamedInto(html, 'views');
  expect(views).toContain('>まだ増え方を出せません<');
  expect(views).toContain(
    '>増えた数は、2つの日の再生数の差で出します。いまこの図で見られる再生数は2026年12月2日の分だけなので、2日分そろうと、ここに週ごとの棒が表示されます（デビューは2026年9月24日）。<',
  );
});

it('dates the chart day by the reading in Japan time, like the update date (#427)', async () => {
  data.streams = [melaStream];
  // Read at 16:00 UTC on 4 December: already 5 December in Japan.
  data.points = [
    { date: '2026-12-04', views: 3_000_000, likes: null, comments: null, viewVelocity: null },
  ];
  data.latestCapturedAt = '2026-12-04T16:00:00Z';
  const html = await htmlOf('ja', 'achichi-mela');
  expect(html).toContain('いま見られる再生数は2026年12月5日の分だけです。');
  expect(html).toContain('再生数は2026年12月5日に更新');
});

it('says only what is needed, not that nothing is recorded, when the chart is empty (#427)', async () => {
  data.streams = [melaStream];
  const html = await htmlOf('ja', 'achichi-mela');
  // The sweep has measured them (the update date shows), but the chart has no day yet.
  expect(html).toContain('再生数は2026年12月2日に更新');
  expect(html).toContain('>2日分の再生数がそろうと、増えた数を出します。<');
  expect(streamedInto(html, 'views')).toContain(
    '>増えた数は、2つの日の再生数の差で出します。2日分の再生数がそろうと、ここに週ごとの棒が表示されます（デビューは2026年9月24日）。<',
  );
  expect(html).not.toContain('記録していません');
});

it("lists a new talent's unit, and links the unit to all of it (#427)", async () => {
  data.streams = [melaStream];
  const html = await htmlOf('ja', 'achichi-mela');
  expect(html).toMatch(
    /data-testid="talent-unit-link"[^>]*href="\/ja\/talents\?group=asobimawaritai">アソビ★まわり隊！</,
  );
  for (const layout of ['list', 'grid']) {
    expect(html).toContain(`data-testid="talent-unit-mates-${layout}"`);
    expect(html).toMatch(
      new RegExp(
        `data-testid="talent-unit-all-${layout}"[^>]*href="/ja/talents\\?group=asobimawaritai"><span[^>]*><span[^>]*>JP アソビ★まわり隊！</span>の4人を一覧で見る<`,
      ),
    );
  }
  expect(html).toContain('>JP アソビ★まわり隊！のほかの3人<');
  for (const mate of ['sorashina-sopia', 'suzuna-tsuzuri', 'hyakuto-kyoko']) {
    expect(html).toContain(`data-testid="talent-unit-mate-${mate}"`);
  }
  expect(html).not.toContain('data-testid="talent-unit-mate-achichi-mela"');
  expect(html).toContain('>2026年9月25日デビュー<');
});

it('links the generation, but lists nobody, for someone who debuted years ago (#427)', async () => {
  data.streams = [suiseiStream];
  const html = await htmlOf('ja', 'hoshimachi-suisei');
  expect(html).toMatch(/data-testid="talent-unit-link"[^>]*href="\/ja\/talents\?group=gen0"/);
  expect(html).not.toContain('data-testid="talent-unit-mates-');
});

it('names and links both groups of someone in two (#654)', async () => {
  data.streams = [{ ...suiseiStream, id: 'f', hostId: 'fubuki', participantIds: ['fubuki'] }];
  const html = await htmlOf('ja', 'fubuki');
  expect(
    [...html.matchAll(/data-testid="talent-unit-link"[^>]*href="([^"]+)">([^<]+)</g)].map(
      ([, href, label]) => [href, label],
    ),
  ).toEqual([
    ['/ja/talents?group=gen1', '1期生'],
    ['/ja/talents?group=gamers', 'ゲーマーズ'],
  ]);
});

/** The shared channel (#532): one video of both, and one of Fuwawa's alone. */
const SHARED: Stream[] = [
  {
    id: 'joint',
    title: 'good morning',
    hostId: 'fuwawa-abyssgard',
    participantIds: ['fuwawa-abyssgard', 'mococo-abyssgard'],
    startedAt: '2026-10-20T12:00:00Z',
    durationMin: 60,
    kind: 'collab',
    tags: ['Minecraft'],
  },
  {
    id: 'solo',
    title: '【FUWAWA SOLO】',
    hostId: 'fuwawa-abyssgard',
    participantIds: ['fuwawa-abyssgard'],
    startedAt: '2026-10-21T12:00:00Z',
    durationMin: 60,
    kind: 'solo',
    tags: ['Minecraft'],
  },
];
const hostedOf = (html: string) =>
  /自分のチャンネルの配信・動画<\/dt><dd[^>]*>([^<]*)</.exec(html)?.[1];

it.each([
  ['fuwawa-abyssgard', '2'],
  ['mococo-abyssgard', '1'],
])('%s has the videos of both, the channel and the note (#532)', async (id, hosted) => {
  data.streams = SHARED;
  const html = await htmlOf('ja', id);
  expect(hostedOf(html)).toBe(hosted);
  expect(guestSpotsOf(html)).toBe('0');
  expect(html).toContain('https://www.youtube.com/channel/UCt9H_RpQzhxzlyBxFqrdHqA');
  for (const section of ['views', 'moments', 'games']) {
    expect(html).toContain(`data-testid="talent-section-${section}"`);
  }
  // Under the numbers, on a PC and on a phone.
  expect(html.match(/は、同じYouTubeチャンネルを使っています。/g)).toHaveLength(2);
});

/** Every partner id in the summary column and in the コラボ section. */
const partnersOn = (html: string) =>
  [...html.matchAll(/data-testid="(?:summary-)?collaborator-(?!row-)([^"]+)"/g)].map(
    (match) => match[1],
  );
const introNoteOf = (html: string) =>
  /data-testid="talent-intro-note"[^>]*>([^<]*)</.exec(html)?.[1]?.replaceAll('&#x27;', "'");

it.each([
  [
    'ja',
    'fuwawa-abyssgard',
    'よく一緒に配信してきたのはKoseki Bijou（1回）です。',
    'モココ・アビスガードとは同じチャンネルで活動しているため、コラボの回数に含めていません。',
  ],
  [
    'ja',
    'mococo-abyssgard',
    'よく一緒に配信してきたのはKoseki Bijou（1回）です。',
    'フワワ・アビスガードとは同じチャンネルで活動しているため、コラボの回数に含めていません。',
  ],
  [
    'en',
    'mococo-abyssgard',
    'They have streamed most often with Koseki Bijou (1 collab).',
    "Fuwawa Abyssgard and Mococo Abyssgard share one channel, so streams they do together aren't counted as collabs.",
  ],
])('/%s/talents/%s names the next partner, and says why (#541)', async (lang, id, partner, note) => {
  data.streams = [
    ...SHARED,
    // More of the two alone than with anyone else.
    { ...SHARED[0], id: 'joint-2', startedAt: '2026-10-22T12:00:00Z' },
    {
      ...SHARED[0],
      id: 'with-bijou',
      participantIds: ['fuwawa-abyssgard', 'koseki-bijou', 'mococo-abyssgard'],
      startedAt: '2026-10-23T12:00:00Z',
    },
  ];
  const html = await htmlOf(lang, id);
  expect(introOf(html)).toContain(partner);
  expect(introNoteOf(html)).toBe(note);
  expect(new Set(partnersOn(html))).toEqual(new Set(['koseki-bijou']));
});

it('names nobody when the two have streamed with no one else (#541)', async () => {
  data.streams = SHARED;
  const html = await htmlOf('ja', 'mococo-abyssgard');
  expect(introOf(html)).toMatch(/デビューしました。$/);
  expect(partnersOn(html)).toEqual([]);
});

it('has the two as partners on someone else’s page, with no note (#541)', async () => {
  data.streams = [
    {
      ...SHARED[0],
      participantIds: ['fuwawa-abyssgard', 'koseki-bijou', 'mococo-abyssgard'],
    },
  ];
  const html = await htmlOf('ja', 'koseki-bijou');
  expect(new Set(partnersOn(html))).toEqual(new Set(['fuwawa-abyssgard', 'mococo-abyssgard']));
  expect(introNoteOf(html)).toBeUndefined();
});

it('has no note about a shared channel for anyone else (#532)', async () => {
  withDirection('hoshimachi-suisei', 34);
  expect(await htmlOf('ja', 'hoshimachi-suisei')).not.toContain('channel-note');
});

/** A song on her channel or, with `hostId`, on someone else's. */
const melaSong = (id: string, viewCount: number | null, more: Partial<MusicVideo> = {}) => ({
  ...karaokeStream(id, 4),
  tags: ['cover'],
  viewCount,
  ...more,
});

it('says which of the song lists are empty, each once (#529)', async () => {
  data.streams = [melaStream];
  data.music = [melaSong('cover', 200_000)];
  const html = await htmlOf('ja', 'achichi-mela');
  expect(html).toContain('<section id="songs" aria-labelledby="top-songs"');
  expect(html.match(/>オリジナル曲は、Shorts を除いてまだありません。</g)).toHaveLength(1);
  expect(html.match(/>現在、大台に届きそうな歌はありません。</g)).toHaveLength(1);
  expect(html).not.toContain('data-testid="top-songs-empty"');
  expect(html).not.toContain('data-testid="talent-karaoke-empty"');
});

it('says 「ほかに」 when a card above is already close to its milestone (#529)', async () => {
  data.streams = [melaStream];
  // 99万: close to 100万, and shown in よく見られている歌.
  data.music = [melaSong('cover', 990_000)];
  const html = await htmlOf('ja', 'achichi-mela');
  expect(html).toContain('>現在、ほかに大台に届きそうな歌はありません。<');
  expect(html).not.toContain('>現在、大台に届きそうな歌はありません。<');
});

it("doesn't say there are no songs when only their view counts are missing (#529)", async () => {
  data.streams = [melaStream];
  data.music = [melaSong('cover', null)];
  const html = await htmlOf('ja', 'achichi-mela');
  expect(html).toContain('>再生数が確認できた歌はまだありません。<');
  expect(html).not.toContain('data-testid="talent-karaoke-empty"');
});

it('leaves the empty song lists out for someone with no videos of their own (#529)', async () => {
  const hostId = 'hyakuto-kyoko';
  const participantIds = [hostId, 'achichi-mela'];
  data.streams = [{ ...melaStream, hostId, participantIds, kind: 'collab' }];
  data.music = [melaSong('cover', 200_000, { hostId, participantIds, kind: 'collab' })];
  const html = await htmlOf('ja', 'achichi-mela');
  // No lives either: no section, no link to it and no empty text (#505).
  expect(sectionsOf(html)).toEqual(['songs', 'collab']);
  expect(html).toContain('data-testid="top-songs"');
  expect(html).not.toMatch(/data-testid="[^"]*-empty"/);
});

it('gives Fuwawa and Mococo the same sections (#529)', async () => {
  data.streams = SHARED;
  const [fuwawa, mococo] = await Promise.all(
    ['fuwawa-abyssgard', 'mococo-abyssgard'].map((id) => htmlOf('ja', id)),
  );
  expect(sectionsOf(mococo)).toEqual(sectionsOf(fuwawa));
  expect(sectionsOf(mococo)).toEqual([
    'songs',
    'lives',
    'views',
    'moments',
    'direction',
    'games',
    'collab',
  ]);
});

/** The slugs in the ライブ section, in order. */
const livesOf = (html: string) =>
  [...html.matchAll(/data-testid="live-([^"]+)"/g)].map(([, slug]) => slug);

it('lists every live to come and the five newest past ones (#505)', async () => {
  data.streams = [{ ...SHARED[0], hostId: 'watame', participantIds: ['watame'] }];
  vi.setSystemTime(new Date('2027-01-10T14:59:00Z'));
  const html = await htmlOf('ja', 'watame');
  expect(livesOf(html)).toEqual([
    'music-stage-2027',
    '8th-fes',
    'serendipity',
    '7th-fes',
    '6th-fes',
    'world-tour-24',
    '5th-fes',
  ]);
  expect(html).toContain('href="/ja/lives?talent=watame"');
  // Only a live's page with a setlist can show just their songs.
  expect(html).toContain('href="/ja/lives/serendipity?talent=watame"');
  expect(html).toContain('href="/ja/lives/8th-fes"');
  expect(html).toContain('>ゲスト<');
  // Only the one with a show today (#660).
  expect(html.split('>本日開催<')).toHaveLength(2);

  // The day after its last one in Japan, a live is past, without a new deploy.
  vi.setSystemTime(new Date('2027-01-10T15:00:00Z'));
  const after = await htmlOf('en', 'watame');
  expect(livesOf(after).slice(0, 2)).toEqual(['8th-fes', 'music-stage-2027']);
  expect(after).not.toContain('data-testid="today-mark"');
});

it('opens the whole setlist when no song there is theirs (#505)', async () => {
  data.streams = [
    { ...SHARED[0], hostId: 'natsuiro-matsuri', participantIds: ['natsuiro-matsuri'] },
  ];
  const html = await htmlOf('ja', 'natsuiro-matsuri');
  expect(html).toContain('href="/ja/lives/world-tour-25"');
});

it('gives a guest of one stop its city and day (#505)', async () => {
  data.streams = [{ ...SHARED[0], hostId: 'ouro-kronii', participantIds: ['ouro-kronii'] }];
  const html = await htmlOf('ja', 'ouro-kronii');
  const row = /data-testid="live-world-tour-25"[\s\S]*?<\/li>/
    .exec(html)?.[0]
    .replace(/<[^>]+>/g, ' ');
  expect(row).toMatch(/07\.12 .*ゲスト\s+シドニー/);
});

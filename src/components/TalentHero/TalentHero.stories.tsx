import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import { putBack } from '@/components/SectionLink/put-back';
import { TalentStatRow } from '@/components/TalentSummary/TalentSummary';
import { TalentTheme } from '@/components/TalentTheme/TalentTheme';
import { Breadcrumb } from '@/components/ui/Breadcrumb/Breadcrumb';
import { PageContainer } from '@/components/ui/PageContainer';
import { ENDED_ACTIVITIES } from '@/data/ended-activities';
import { TALENTS } from '@/data/hololive';
import { groupsOf } from '@/data/talent-groups';
import { TALENT_PICTURES } from '@/data/talent-pictures';
import { buildTalentSummary, type TalentSummaryInput } from '@/domain/summary/talent-summary';
import type { TalentDirection } from '@/domain/talent/direction';
import { talentTheme } from '@/domain/talent/talent-theme';
import { affiliationParts } from '@/i18n/affiliation-label';
import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';
import { sharedChannelNote } from '@/i18n/talent-name';
import { pageTrail } from '@/seo/page-trail';

import { CelebrationLocalTime } from './CelebrationLocalTime';
import { TalentHero } from './TalentHero';

/** As on the talent page: the colours of the talent with this name. */
const themeOf = (name: string) =>
  talentTheme(TALENTS.find((talent) => [talent.nameJp, talent.name].includes(name))?.color ?? '');

const ENDED_IDS = new Set(ENDED_ACTIVITIES.map((entry) => entry.talentId));

/**
 * The sentence under the name, as the talent page builds it (#445): the roster's
 * branch, unit and debut, whether their activity ended, and what the page passes
 * for the rest.
 */
const introOf = (
  lang: 'ja' | 'en',
  id: string,
  more: Partial<Pick<TalentSummaryInput, 'direction' | 'partner'>> = {},
) => {
  const talent = TALENTS.find((entry) => entry.id === id);
  if (!talent) throw new Error(`No talent ${id}`);
  const { branch } = affiliationParts(talent.generation, lang);
  return buildTalentSummary(
    {
      name: lang === 'ja' ? (talent.nameJp ?? talent.name) : talent.name,
      branch: { label: `hololive ${branch}`, href: `/${lang}/branches/${branch.toLowerCase()}` },
      units: groupsOf(talent).map((group) => ({
        label: affiliationParts(group, lang).unit,
        href: `/${lang}/talents?group=${group}`,
      })),
      debut: new Intl.DateTimeFormat(lang, {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
        timeZone: 'UTC',
      }).format(new Date(talent.debutDate)),
      debutYear: Number(talent.debutDate.slice(0, 4)),
      direction: null,
      partner: null,
      ended: ENDED_IDS.has(id),
      ...more,
    },
    (lang === 'ja' ? ja : en).summary.talent,
    lang,
  );
};

/** 配信の傾向 for three years, the last up to 3 December: games, then song and dance. */
const DIRECTION: TalentDirection = {
  years: [2024, 2025, 2026],
  latestAt: '2026-12-03T12:00:00Z',
  rows: [
    { group: 'music', shares: [20, 30, 34.0], max: 34 },
    { group: 'game', shares: [50, 45, 42.6], max: 50 },
    { group: 'chatting', shares: [20, 15, 13.4], max: 20 },
    { group: 'other', shares: [10, 10, 10], max: 10 },
  ],
  highest: null,
};

/** A newcomer's: most of it games, the rest too small to name. */
const NEWCOMER_DIRECTION: TalentDirection = {
  years: [2026],
  latestAt: '2026-12-03T12:00:00Z',
  rows: [
    { group: 'game', shares: [50], max: 50 },
    { group: 'music', shares: [10], max: 10 },
    { group: 'chatting', shares: [9.9], max: 9.9 },
  ],
  highest: null,
};

/** The second sentence starts at the left edge of a line of its own (#540). */
const expectTwoLines = async (canvasElement: HTMLElement) => {
  const intro = within(canvasElement).getByTestId('talent-intro');
  const breaks = intro.querySelectorAll('br');
  await expect(breaks).toHaveLength(1);
  const before = document.createRange();
  before.setStart(intro, 0);
  before.setEndBefore(breaks[0]);
  const after = document.createRange();
  after.setStartAfter(breaks[0]);
  after.setEnd(intro, intro.childNodes.length);
  const [first] = [...after.getClientRects()].filter(({ width }) => width > 0);
  await expect(Math.round(first.left)).toBe(Math.round(intro.getBoundingClientRect().left));
  await expect(first.top).toBeGreaterThanOrEqual(before.getBoundingClientRect().bottom - 1);
};

const trailOf = (name: string, lang: 'ja' | 'en') => {
  const dict = lang === 'ja' ? ja : en;
  return (
    <Breadcrumb
      crumbs={pageTrail(
        lang,
        dict,
        { name: dict.meta.talentsTitle, path: `/${lang}/talents` },
        { name, path: `/${lang}/talents/id` },
      )}
      navLabel={dict.nav.breadcrumb}
    />
  );
};

const meta = {
  render: (args) => <TalentHero {...args} trail={args.trail ?? trailOf(args.name, 'ja')} />,
  title: 'Talent/TalentHero',
  component: TalentHero,
  parameters: { layout: 'fullscreen', nextjs: { appDirectory: true } },
  args: {
    name: 'さくらみこ',
    intro: introOf('ja', 'miko', {
      direction: DIRECTION,
      partner: { name: '星街すいせい', sessions: 120 },
    }),
    penlight: '公式ペンライト：ライトピンク（hololive\u00a07th\u00a0fes.）',
    trail: null,
    songs: { label: '歌った曲を見る', href: '/ja/talents/miko/music' },
    art: [
      { videoId: 'XZvQ8YB01UM', vertical: true },
      { videoId: 'wye1FZ0Dp0s', vertical: true },
    ],
  },
  decorators: [
    (Story, { args }) => (
      <TalentTheme theme={themeOf(args.name)}>
        <div className="min-h-screen">
          <PageContainer gap="md">
            <Story />
          </PageContainer>
        </div>
      </TalentTheme>
    ),
  ],
} satisfies Meta<typeof TalentHero>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Two vertical pictures fill the picture area, with nothing cut off. */
export const Populated: Story = {
  play: async ({ canvasElement }) => {
    await expectTwoLines(canvasElement);
    const canvas = within(canvasElement);
    const title = canvas.getByRole('heading', { level: 1 });
    await expect(title).toHaveTextContent('さくらみこ');
    // Her roster colour, not the site's.
    await expect(title).toHaveStyle({ color: 'rgb(255, 156, 180)' });
    await expect(canvas.getByTestId('talent-songs-link')).toHaveAttribute(
      'href',
      '/ja/talents/miko/music',
    );
    await expect(canvas.getByTestId('talent-hero-art').children).toHaveLength(2);
    // Who she is, with the branch and unit as links (#445).
    await expect(canvas.getByTestId('talent-intro')).toHaveTextContent(
      'さくらみこは、hololive JP の0期生のタレントで、2018年8月1日にデビューしました。2026年の動画はゲーム（42.6%）と歌と踊り（34.0%）が多く、よく一緒に配信してきたのは星街すいせい（120回）です。',
    );
    await expect(canvas.getByTestId('talent-branch-link')).toHaveAttribute(
      'href',
      '/ja/branches/jp',
    );
    await expect(canvas.getByTestId('talent-unit-link')).toHaveAttribute(
      'href',
      '/ja/talents?group=gen0',
    );
    // Plain text in the page's muted colour, never in the penlight's.
    const penlight = canvas.getByTestId('talent-penlight');
    await expect(penlight).toHaveTextContent('公式ペンライト：ライトピンク（hololive 7th fes.）');
    await expect(penlight).toHaveStyle({ color: 'rgb(227, 232, 243)' });
    await expect(penlight.children).toHaveLength(0);
  },
};

/** One landscape picture keeps its own shape. */
export const OneLandscape: Story = {
  args: { art: [{ videoId: '8ZP5eqm4JqM', vertical: false }] },
};

/** One vertical picture takes half of the picture area. */
export const OneVertical: Story = {
  args: { art: [{ videoId: 'XZvQ8YB01UM', vertical: true }] },
};

/** On a phone, a long name steps down in size, and breaks after 「・」. */
export const LongName: Story = {
  globals: { viewport: { value: 'mobile2' } },
  args: { name: 'ネリッサ・レイヴンクロフト' },
  play: async ({ canvasElement }) => {
    const hero = within(canvasElement).getByTestId('talent-hero');
    await expect(hero.scrollWidth).toBeLessThanOrEqual(hero.clientWidth);
    const title = within(canvasElement).getByRole('heading', { level: 1 });
    await expect(title).toHaveTextContent('ネリッサ・レイヴンクロフト');
    await expect(title.querySelectorAll('wbr')).toHaveLength(1);
  },
};

/** No official penlight colour: nothing is shown, not even a blank line. */
export const NoPenlight: Story = {
  args: {
    name: '九十九佐命',
    intro: introOf('ja', 'tsukumo-sana'),
    penlight: null,
    songs: { label: '歌った曲を見る', href: '/ja/talents/tsukumo-sana/music' },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByTestId('talent-penlight')).toBeNull();
    const facts = canvas.getByTestId('talent-intro');
    await expect(facts.nextElementSibling).toBe(
      canvas.getByTestId('talent-songs-link').parentElement,
    );
  },
};

/** Someone who has left. The fes. shows which list it is from, not that it's current. */
export const OlderFes: Story = {
  args: {
    name: '湊あくあ',
    intro: introOf('ja', 'minato-aqua'),
    penlight: '公式ペンライト：ライトピンク（hololive\u00a05th\u00a0fes.）',
    songs: { label: '歌った曲を見る', href: '/ja/talents/minato-aqua/music' },
  },
};

/** 配信の傾向 up to their last year with videos. */
const GRADUATE_DIRECTION: TalentDirection = {
  years: [2022, 2023, 2024],
  latestAt: '2024-08-28T00:00:00Z',
  rows: [
    { group: 'music', shares: [20, 22, 25.4], max: 25.4 },
    { group: 'game', shares: [60, 58, 51.2], max: 60 },
    { group: 'chatting', shares: [10, 12, 15.1], max: 15.1 },
    { group: 'shorts', shares: [5, 5, 5], max: 5 },
    { group: 'other', shares: [5, 3, 3.3], max: 5 },
  ],
  highest: null,
};

/**
 * Someone who graduated (#445 review): the sentence is in the past, and doesn't say
 * they are a member now. The page shows no end date, so neither does it.
 */
export const Graduate: Story = {
  args: {
    name: '湊あくあ',
    intro: introOf('ja', 'minato-aqua', {
      direction: GRADUATE_DIRECTION,
      partner: { name: '紫咲シオン', sessions: 212 },
    }),
    songs: { label: '歌った曲を見る', href: '/ja/talents/minato-aqua/music' },
  },
  play: async ({ canvasElement }) => {
    await expectTwoLines(canvasElement);
    const intro = within(canvasElement).getByTestId('talent-intro');
    await expect(intro).toHaveTextContent(
      '湊あくあは、2018年8月8日にhololive JP の2期生としてデビューし、現在は配信をしていません。2024年の動画はゲーム（51.2%）と歌と踊り（25.4%）が多く、よく一緒に配信していたのは紫咲シオン（212回）です。',
    );
    await expect(intro).not.toHaveTextContent('のタレントで');
  },
};

/** The same, in English. */
export const GraduateInEnglish: Story = {
  args: {
    name: 'Minato Aqua',
    intro: introOf('en', 'minato-aqua', {
      direction: GRADUATE_DIRECTION,
      partner: { name: 'Murasaki Shion', sessions: 212 },
    }),
    songs: { label: 'See their songs', href: '/en/talents/minato-aqua/music' },
  },
  play: async ({ canvasElement }) => {
    await expectTwoLines(canvasElement);
    await expect(within(canvasElement).getByTestId('talent-intro')).toHaveTextContent(
      'Minato Aqua debuted on August 8, 2018 with hololive JP’s Gen 2 and is no longer streaming. Many of their videos in 2024 were games (51.2%) or song and dance (25.4%), and they streamed most often with Murasaki Shion (212 collabs).',
    );
  },
};

/** On the narrowest phone: nothing is cut off. */
export const GraduateOnAPhone: Story = {
  ...Graduate,
  globals: { viewport: { value: 'mobile1' } },
  play: async ({ canvasElement }) => {
    await expectTwoLines(canvasElement);
    const hero = within(canvasElement).getByTestId('talent-hero');
    await expect(hero.scrollWidth).toBeLessThanOrEqual(hero.clientWidth);
  },
};

/** Nothing is cut off, and the colour and the fes. are each on one line. */
const wrapsBetweenParts: Story['play'] = async ({ canvasElement }) => {
  const canvas = within(canvasElement);
  const text = canvas.getByTestId('talent-penlight').firstChild as Text;
  const end = text.data.search(/ ?[(（]/);
  for (const [from, to] of [
    [text.data.search(/(?<=: |：)/), end],
    [text.data.search(/[(（]/), text.length],
  ]) {
    const range = document.createRange();
    range.setStart(text, from);
    range.setEnd(text, to);
    await expect(new Set([...range.getClientRects()].map(({ top }) => top)).size).toBe(1);
  }
  for (const id of ['talent-hero', 'talent-penlight']) {
    const box = canvas.getByTestId(id);
    await expect(box.scrollWidth).toBeLessThanOrEqual(box.clientWidth);
  }
};

/** The longest Japanese line, on the narrowest phone: it wraps. */
export const LongPenlightOnAPhone: Story = {
  globals: { viewport: { value: 'mobile1' } },
  args: {
    name: '風真いろは',
    intro: introOf('ja', 'kazama-iroha'),
    penlight: '公式ペンライト：ライトグリーン（hololive\u00a07th\u00a0fes.）',
    songs: { label: '歌った曲を見る', href: '/ja/talents/kazama-iroha/music' },
  },
  play: wrapsBetweenParts,
};

/** The same line with text at 1.5 times the size: the colour still stays on one line. */
export const LongPenlightWithLargeText: Story = {
  ...LongPenlightOnAPhone,
  beforeEach: () => {
    const root = document.documentElement;
    const { fontSize } = root.style;
    root.style.fontSize = '150%';
    return () => {
      root.style.fontSize = fontSize;
    };
  },
};

/** The longest English line, with a long name, on the narrowest phone. */
export const LongPenlightInEnglish: Story = {
  globals: { viewport: { value: 'mobile1' } },
  args: {
    name: 'Aki Rosenthal',
    intro: introOf('en', 'aki-rosenthal'),
    penlight: 'Official penlight: Light green (hololive\u00a07th\u00a0fes.)',
    trail: trailOf('Aki Rosenthal', 'en'),
    songs: { label: 'See their songs', href: '/en/talents/aki-rosenthal/music' },
  },
  play: wrapsBetweenParts,
};

/** A new talent with no videos, songs, pictures or penlight colour. */
export const NewTalent: Story = {
  args: {
    name: '熱千めら',
    intro: introOf('ja', 'achichi-mela'),
    penlight: null,
    songs: null,
    art: [],
  },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByTestId('talent-intro-note')).toBeNull();
    // One sentence: no break after it (#540).
    await expect(canvasElement.querySelector('[data-testid="talent-intro"] br')).toBeNull();
    const canvas = within(canvasElement);
    // No videos yet: only who she is.
    await expect(canvas.getByTestId('talent-intro')).toHaveTextContent(
      '熱千めらは、hololive JP のアソビ★まわり隊！のタレントで、2026年9月24日にデビューしました。',
    );
    // Her roster colour.
    await expect(canvas.getByRole('heading', { level: 1 })).toHaveStyle({
      color: 'rgb(83, 176, 255)',
    });
    await expect(canvas.queryByTestId('talent-penlight')).toBeNull();
    await expect(canvas.queryByTestId('talent-songs-link')).toBeNull();
    await expect(canvas.queryByTestId('talent-hero-art')).toBeNull();
  },
};

/**
 * A new talent who so far only sings in karaoke streams (#427), on a phone: the unit
 * links to the rest of it, 集計中 says why, and the songs button names the karaoke
 * streams and goes to the 歌 section on the page.
 */
export const NewTalentSingingInKaraoke: Story = {
  globals: { viewport: { value: 'mobile2' } },
  args: {
    name: '熱千めら',
    // Debuted this year: 「デビューしてからの動画は」, and one kind only (#445).
    intro: introOf('ja', 'achichi-mela', {
      direction: NEWCOMER_DIRECTION,
      partner: { name: '百灯キョーコ', sessions: 7 },
    }),
    penlight: null,
    celebration: '次の記念日　誕生日、4月16日（あと133日）',
    songs: { label: '歌枠を見る（2本）', href: '#songs' },
    channel: {
      label: 'YouTubeチャンネル',
      shortLabel: 'YouTube',
      href: 'https://www.youtube.com/channel/UC8eitCE9Z6EwUCs-VUi1blg',
      newTab: '（新しいタブで開きます）',
    },
    art: [{ videoId: 'mela-karaoke', vertical: false }],
    stats: (
      <TalentStatRow
        label="主な数字"
        stats={[
          { label: '90日の再生', value: '集計中', unit: '' },
          { label: '自分の配信・動画', value: '15', unit: '本' },
          { label: 'ほかへの出演', value: '9', unit: '本' },
        ]}
        note="いま見られる再生数は2026年12月4日の分だけです。2日分の再生数がそろうと、増えた数を出します。"
      />
    ),
  },
  play: async ({ canvasElement }) => {
    await expectTwoLines(canvasElement);
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('talent-unit-link')).toHaveAttribute(
      'href',
      '/ja/talents?group=asobimawaritai',
    );
    await expect(canvas.getByTestId('talent-intro')).toHaveTextContent(
      'デビューしてからの動画はゲームがいちばん多く（50.0%）、よく一緒に配信してきたのは百灯キョーコ（7回）です。',
    );
    await expect(canvas.getByTestId('talent-songs-link')).toHaveAttribute('href', '#songs');
    await expect(canvas.getByTestId('talent-songs-link')).toHaveTextContent('歌枠を見る（2本）');
    await expect(canvas.getByTestId('talent-stat-row-note')).toBeVisible();
    const hero = canvas.getByTestId('talent-hero');
    await expect(hero.scrollWidth).toBeLessThanOrEqual(hero.clientWidth);
  },
};

/** 「歌枠を見る」 scrolls to the songs on the same page, like the table of contents (#548). */
export const SongsButtonScrolls: Story = {
  args: {
    name: '熱千めら',
    intro: introOf('ja', 'achichi-mela'),
    penlight: null,
    songs: { label: '歌枠を見る（2本）', href: '#songs' },
    art: [{ videoId: 'mela-karaoke', vertical: false }],
  },
  beforeEach: putBack,
  render: (args) => (
    <>
      <TalentHero {...args} />
      <div className="h-[60vh] shrink-0" />
      <section id="songs" data-testid="songs" className="h-[150vh] shrink-0">
        <h2 className="text-2xl">歌枠</h2>
      </section>
    </>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByTestId('talent-songs-link'));
    await expect(window.location.hash).toBe('#songs');
    const songs = canvas.getByTestId('songs');
    await waitFor(() => expect(Math.abs(songs.getBoundingClientRect().top)).toBeLessThan(2), {
      timeout: 3000,
    });
    await expect(songs).toHaveFocus();
  },
};

/** The longest generation name in Japanese, on the narrowest phone. */
export const LongGenerationOnAPhone: Story = {
  globals: { viewport: { value: 'mobile1' } },
  args: { ...NewTalent.args, name: '百灯キョーコ', intro: introOf('ja', 'hyakuto-kyoko') },
  play: async ({ canvasElement }) => {
    const hero = within(canvasElement).getByTestId('talent-hero');
    await expect(hero).toHaveTextContent('アソビ★まわり隊！');
    await expect(hero.scrollWidth).toBeLessThanOrEqual(hero.clientWidth);
  },
};

/** And in English, with the darkest of their colours. */
export const LongGenerationInEnglish: Story = {
  globals: { viewport: { value: 'mobile1' } },
  args: {
    ...NewTalent.args,
    name: 'Suzuna Tsuzuri',
    intro: introOf('en', 'suzuna-tsuzuri'),
    trail: trailOf('Suzuna Tsuzuri', 'en'),
  },
  play: async ({ canvasElement }) => {
    const hero = within(canvasElement).getByTestId('talent-hero');
    await expect(hero).toHaveTextContent('ASOBI★MAWARI-TAI!');
    await expect(hero.scrollWidth).toBeLessThanOrEqual(hero.clientWidth);
  },
};

/** In two groups (#654): both are named, each a link to its own list. */
export const TwoGroups: Story = {
  args: { name: '白上フブキ', intro: introOf('ja', 'fubuki') },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('talent-intro')).toHaveTextContent(
      '白上フブキは、hololive JP の1期生、ゲーマーズのタレントで、2018年6月1日にデビューしました。',
    );
    const links = canvas.getAllByTestId('talent-unit-link');
    await expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '/ja/talents?group=gen1',
      '/ja/talents?group=gamers',
    ]);
    const hero = canvas.getByTestId('talent-hero');
    await expect(hero.scrollWidth).toBeLessThanOrEqual(hero.clientWidth);
  },
};

export const TwoGroupsOnAPhone: Story = {
  ...TwoGroups,
  globals: { viewport: { value: 'mobile1' } },
};

export const TwoGroupsInEnglishOnAPhone: Story = {
  globals: { viewport: { value: 'mobile1' } },
  args: {
    name: 'Shirakami Fubuki',
    intro: introOf('en', 'fubuki'),
    trail: trailOf('Shirakami Fubuki', 'en'),
  },
  play: async ({ canvasElement }) => {
    const hero = within(canvasElement).getByTestId('talent-hero');
    await expect(hero).toHaveTextContent('hololive JP’s Gen 1 and Gamers');
    await expect(hero.scrollWidth).toBeLessThanOrEqual(hero.clientWidth);
  },
};

/**
 * The long English case (HU-talent boards): an EN talent, the branch and unit as
 * links, two kinds and her partner. The branch is said once, inside "hololive EN".
 */
export const EnglishLongIntro: Story = {
  args: {
    name: 'Elizabeth Rose Bloodflame',
    intro: introOf('en', 'elizabeth-rose-bloodflame', {
      direction: DIRECTION,
      partner: { name: 'Gigi Murin', sessions: 147 },
    }),
    penlight: 'Official penlight: Red (hololive 7th fes.)',
    trail: trailOf('Elizabeth Rose Bloodflame', 'en'),
    songs: { label: 'See their songs', href: '/en/talents/elizabeth-rose-bloodflame/music' },
    art: [],
  },
  play: async ({ canvasElement }) => {
    await expectTwoLines(canvasElement);
    const canvas = within(canvasElement);
    const intro = canvas.getByTestId('talent-intro');
    await expect(intro).toHaveTextContent(
      'Elizabeth Rose Bloodflame is a member of hololive EN’s Justice who debuted on June 22, 2024. Many of their videos in 2026 are games (42.6%) or song and dance (34.0%), and they have streamed most often with Gigi Murin (147 collabs).',
    );
    await expect(canvas.getByTestId('talent-branch-link')).toHaveTextContent('hololive EN');
    await expect(intro.textContent?.match(/EN/g)).toHaveLength(1);
  },
};

/** The same, on the narrowest phone: names, dates and counts stay whole, nothing overflows. */
export const EnglishLongIntroOnAPhone: Story = {
  ...EnglishLongIntro,
  globals: { viewport: { value: 'mobile1' } },
  play: async ({ canvasElement }) => {
    await expectTwoLines(canvasElement);
    const canvas = within(canvasElement);
    const hero = canvas.getByTestId('talent-hero');
    await expect(hero.scrollWidth).toBeLessThanOrEqual(hero.clientWidth);
    for (const text of ['June 22, 2024.', 'Gigi Murin (147 collabs).']) {
      const part = [...canvas.getByTestId('talent-intro').querySelectorAll('span')].find(
        (span) => span.textContent === text,
      );
      await expect(part?.getClientRects()).toHaveLength(1);
    }
  },
};

/** No partner and one kind only: the second sentence ends after the kind. */
export const NoPartner: Story = {
  args: {
    intro: introOf('ja', 'miko', { direction: NEWCOMER_DIRECTION }),
  },
  play: async ({ canvasElement }) => {
    await expectTwoLines(canvasElement);
    await expect(within(canvasElement).getByTestId('talent-intro')).toHaveTextContent(
      /2018年8月1日にデビューしました。2026年の動画はゲームがいちばん多いです（50\.0%）。$/,
    );
  },
};

const CHANNEL = {
  label: 'YouTubeチャンネル',
  shortLabel: 'YouTube',
  href: 'https://www.youtube.com/channel/UC-hM6YJuNYVAmUWxeIr9FeA',
  newTab: '（新しいタブで開きます）',
};

/**
 * The design's top: the next celebration under the penlight, and the channel as an
 * outline button beside the songs.
 */
export const WithCelebrationAndChannel: Story = {
  args: {
    celebration: '次の記念日　誕生日、3月5日（あと92日）',
    channel: CHANNEL,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const line = canvas.getByTestId('talent-celebration');
    // The ideographic space is kept, so the label stands apart as in the design.
    await expect(line.textContent).toBe('次の記念日　誕生日、3月5日（あと92日）');
    await expect(canvas.getByTestId('talent-penlight').nextElementSibling).toBe(line);
    const channel = canvas.getByTestId('talent-channel-link');
    await expect(channel).toHaveAttribute('target', '_blank');
    await expect(channel).toHaveAttribute('rel', 'noopener noreferrer');
    // The arrow is hidden; screen readers hear that it opens a new tab instead.
    await expect(channel).toHaveAccessibleName(/^YouTubeチャンネル ?（新しいタブで開きます）$/);
    // An outline, not a second filled button.
    await expect(channel).toHaveStyle({ backgroundColor: 'rgba(0, 0, 0, 0)' });
    for (const button of [channel, canvas.getByTestId('talent-songs-link')]) {
      await expect(button.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    }
  },
};

const X_MAIN = { handle: 'sakuramiko35', href: 'https://x.com/sakuramiko35' };
const X_SUB = { handle: 'mikochisub', href: 'https://x.com/mikochisub', note: 'サブ' };

/** Two X accounts under the buttons (#670): the second one says it is one. */
export const WithTwoXAccounts: Story = {
  args: {
    ...WithCelebrationAndChannel.args,
    x: { accounts: [X_MAIN, X_SUB], newTab: CHANNEL.newTab },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const [main, sub] = within(canvas.getByTestId('talent-x')).getAllByRole('link');
    await expect(main).toHaveAccessibleName(/^X @sakuramiko35 ?（新しいタブで開きます）$/);
    await expect(sub).toHaveAccessibleName(/^X @mikochisub サブ ?（新しいタブで開きます）$/);
    for (const link of [main, sub]) {
      await expect(link).toHaveAttribute('target', '_blank');
      await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
      await expect(link.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    }
    // Outlined button, so the white icon.
    await expect(canvas.getByTestId('brand-logo-youtube')).toBeVisible();
    const hero = canvas.getByTestId('talent-hero');
    await expect(hero.scrollWidth).toBeLessThanOrEqual(hero.clientWidth);
  },
};

/** On a phone both buttons stay on one line. The second account wraps if it doesn't fit. */
export const TwoXAccountsOnAPhone: Story = {
  ...WithTwoXAccounts,
  globals: { viewport: { value: 'mobile2' } },
  play: async (context) => {
    await WithTwoXAccounts.play?.(context);
    const canvas = within(context.canvasElement);
    const top = (element: HTMLElement) => element.getBoundingClientRect().top;
    await expect(top(canvas.getByTestId('talent-channel-link'))).toBe(
      top(canvas.getByTestId('talent-songs-link')),
    );
  },
};

/** The same on the narrowest phone, where the two buttons were on two lines before too. */
export const TwoXAccountsOnASmallPhone: Story = {
  ...WithTwoXAccounts,
  globals: { viewport: { value: 'mobile1' } },
};

/** Most people have one account. */
export const WithOneXAccount: Story = {
  args: {
    ...WithCelebrationAndChannel.args,
    x: { accounts: [X_MAIN], newTab: CHANNEL.newTab },
  },
  play: async ({ canvasElement }) => {
    await expect(
      within(within(canvasElement).getByTestId('talent-x')).getAllByRole('link'),
    ).toHaveLength(1);
  },
};

/** No channel id: the X link is still there, under the songs button. */
export const XWithoutAChannel: Story = {
  args: { x: { accounts: [X_MAIN], newTab: CHANNEL.newTab } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByTestId('talent-channel-link')).toBeNull();
    await expect(canvas.getByTestId('talent-x')).toBeVisible();
  },
};

/** Their birthday is today. */
export const BirthdayToday: Story = {
  args: {
    celebration: '次の記念日　誕生日とデビュー9周年、3月22日（今日）',
    channel: CHANNEL,
  },
};

/**
 * On a phone, the three numbers go between the facts and the buttons. They are not
 * shown from `lg`, where the summary column has them.
 */
export const NumbersOnAPhone: Story = {
  globals: { viewport: { value: 'mobile2' } },
  args: {
    celebration: '次の記念日　誕生日、3月5日（あと92日）',
    channel: CHANNEL,
    stats: (
      <TalentStatRow
        label="主な数字"
        stats={[
          { label: '90日の再生', value: '+1,203', unit: '万' },
          { label: '自分の配信・動画', value: '1,987', unit: '本' },
          { label: 'ほかへの出演', value: '1,420', unit: '回' },
        ]}
      />
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('talent-stat-row')).toBeVisible();
    const hero = canvas.getByTestId('talent-hero');
    await expect(hero.scrollWidth).toBeLessThanOrEqual(hero.clientWidth);
    // Both buttons on one line, the channel one with its short label. (On the narrowest
    // phones, 320px, the channel button wraps to the next line.)
    const channel = canvas.getByTestId('talent-channel-link');
    await expect(channel).toHaveAccessibleName(/^YouTube ?（新しいタブで開きます）$/);
    await expect(channel.getBoundingClientRect().top).toBe(
      canvas.getByTestId('talent-songs-link').getBoundingClientRect().top,
    );
  },
};

/** The same numbers are hidden on a PC. */
export const NumbersHiddenOnAPc: Story = {
  args: NumbersOnAPhone.args,
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTestId('talent-stat-row')).not.toBeVisible();
  },
};

const SOPIA = TALENT_PICTURES.find((picture) => picture.talentId === 'sorashina-sopia');

/**
 * Someone with no videos yet (D-empty-sp): their `/talents` picture, large, and the
 * channel as the main button, since there are no songs.
 */
export const NewTalentWithPortrait: Story = {
  args: {
    name: '宙科そぴあ',
    intro: introOf('ja', 'sorashina-sopia'),
    penlight: null,
    celebration: '次の記念日　誕生日、6月13日（あと192日）',
    songs: null,
    channel: { ...CHANNEL, label: 'YouTubeチャンネルを開く' },
    x: {
      accounts: [{ handle: 'sorashina_sopia', href: 'https://x.com/sorashina_sopia' }],
      newTab: CHANNEL.newTab,
    },
    art: [],
    portrait: SOPIA ? { videoId: SOPIA.videoId, crop: SOPIA.crop } : null,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('talent-hero-portrait')).toBeInTheDocument();
    const channel = canvas.getByTestId('talent-channel-link');
    await expect(channel).not.toHaveStyle({ backgroundColor: 'rgba(0, 0, 0, 0)' });
    // On the light button, YouTube's black icon.
    await expect(within(channel).getByTestId('brand-logo-youtube-black')).toBeVisible();
  },
};

/** The same, on a phone: the picture comes first, as in the design. */
export const NewTalentOnAPhone: Story = {
  args: NewTalentWithPortrait.args,
  globals: { viewport: { value: 'mobile1' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const portrait = canvas.getByTestId('talent-hero-portrait');
    const title = canvas.getByRole('heading', { level: 1 });
    await expect(portrait.getBoundingClientRect().bottom).toBeLessThanOrEqual(
      title.getBoundingClientRect().top,
    );
  },
};

/** The English page as the server sends it (HT-pc). */
const ENGLISH_CELEBRATION = {
  name: 'Usada Pekora',
  intro: introOf('en', 'pekora'),
  penlight: 'Official penlight: Light blue (hololive 7th fes.)',
  celebration: 'Next celebration: birthday, January 12 in Japan (in 39 days)',
  trail: trailOf('Usada Pekora', 'en'),
  songs: { label: 'See their songs', href: '/en/talents/pekora/music' },
  channel: { ...CHANNEL, label: 'YouTube channel', newTab: '(opens in a new tab)' },
  x: {
    accounts: [{ handle: 'usadapekora', href: 'https://x.com/usadapekora' }],
    newTab: '(opens in a new tab)',
  },
};

/**
 * #431: on the English site the day stays Japan's, and a second line says when that
 * day starts on the viewer's clock (here New York). The browser adds it after load.
 */
export const EnglishViewerTime: Story = {
  args: {
    ...ENGLISH_CELEBRATION,
    celebrationLocal: (
      <CelebrationLocalTime
        date="2027-01-12"
        template={en.talent.frame.celebration.local}
        locale="en"
        timeZone="America/New_York"
      />
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('talent-celebration')).toHaveTextContent(
      'January 12 in Japan (in 39 days)',
    );
    await expect(canvas.getByTestId('talent-celebration-local')).toHaveTextContent(
      /^That day starts Monday, January 11, 10:00\sAM your time \(New York\)\.$/,
    );
  },
};

/** The same, on a phone. */
export const EnglishViewerTimeOnAPhone: Story = {
  ...EnglishViewerTime,
  globals: { viewport: { value: 'mobile1' } },
};

/** Edge: a viewer ahead of Japan (Auckland): the same day, later on their clock. */
export const EnglishViewerAheadOfJapan: Story = {
  args: {
    ...ENGLISH_CELEBRATION,
    celebrationLocal: (
      <CelebrationLocalTime
        date="2027-01-12"
        template={en.talent.frame.celebration.local}
        locale="en"
        timeZone="Pacific/Auckland"
      />
    ),
  },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTestId('talent-celebration-local')).toHaveTextContent(
      /^That day starts Tuesday, January 12, 4:00\sAM your time \(Auckland\)\.$/,
    );
  },
};

/** A viewer on Japan's clock: nothing is added, and no room is kept. */
export const EnglishViewerInJapan: Story = {
  args: {
    ...ENGLISH_CELEBRATION,
    celebrationLocal: (
      <CelebrationLocalTime
        date="2027-01-12"
        template={en.talent.frame.celebration.local}
        locale="en"
        timeZone="Asia/Tokyo"
      />
    ),
  },
  play: async ({ canvasElement }) => {
    const line = within(canvasElement).getByTestId('talent-celebration-local');
    await expect(line).toBeEmptyDOMElement();
    // No gap under the celebration.
    await expect(line.getBoundingClientRect().height).toBe(0);
  },
};

/**
 * Before hydration, for a viewer whose clock differs from Japan's: the head script has
 * marked `<html>`, so the line's room is kept, empty, and nothing moves when it fills.
 */
export const EnglishRoomBeforeHydration: Story = {
  args: {
    ...ENGLISH_CELEBRATION,
    celebrationLocal: (
      <CelebrationLocalTime
        date="2027-01-12"
        template={en.talent.frame.celebration.local}
        locale="en"
        timeZone={null}
      />
    ),
  },
  globals: { viewport: { value: 'mobile1' } },
  beforeEach: () => {
    document.documentElement.setAttribute('data-viewer-zone', 'other');
    return () => document.documentElement.removeAttribute('data-viewer-zone');
  },
  play: async ({ canvasElement }) => {
    const line = within(canvasElement).getByTestId('talent-celebration-local');
    await expect(line).toBeEmptyDOMElement();
    await expect(line.getBoundingClientRect().height).toBeGreaterThan(30);
  },
};

/** No songs, penlight colour or pictures: only the name and facts, with no empty frame. */
export const Empty: Story = {
  args: { penlight: null, songs: null, art: [] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByTestId('talent-songs-link')).toBeNull();
    await expect(canvas.queryByTestId('talent-hero-art')).toBeNull();
  },
};

/** Fuwawa's 配信の傾向: games, then song and dance. */
const FUWAWA_DIRECTION: TalentDirection = {
  years: [2025, 2026],
  latestAt: '2026-12-03T12:00:00Z',
  rows: [
    { group: 'game', shares: [50, 54.2], max: 54.2 },
    { group: 'music', shares: [20, 17.5], max: 20 },
    { group: 'chatting', shares: [15, 12], max: 15 },
  ],
  highest: null,
};

/** What the two pages share: the note on who the videos belong to (#532), with the numbers. */
const sharedStats = (lang: 'ja' | 'en') => (
  <TalentStatRow
    label={lang === 'ja' ? '主な数字' : 'Main numbers'}
    stats={[
      {
        label: lang === 'ja' ? '90日の再生' : '90-day views',
        value: '+898',
        unit: lang === 'ja' ? '万' : 'K',
      },
      { label: lang === 'ja' ? '自分の配信・動画' : 'Own streams', value: '1,026', unit: '' },
      { label: lang === 'ja' ? 'ほかへの出演' : 'Guest spots', value: '430', unit: '' },
    ]}
    channelNote={sharedChannelNote(
      (lang === 'ja' ? ja : en).talent.frame.sharedChannel,
      TALENTS,
      lang,
    )}
  />
);
const introNoteOf = (lang: 'ja' | 'en', id: string) =>
  sharedChannelNote((lang === 'ja' ? ja : en).talent.frame.notCollab, TALENTS, lang, id);

/** The note is right under the intro and above the penlight, smaller, and nothing overflows. */
const expectIntroNote = async (canvasElement: HTMLElement, text: string) => {
  const canvas = within(canvasElement);
  const note = canvas.getByTestId('talent-intro-note');
  await expect(note).toHaveTextContent(text);
  await expect(canvas.getByTestId('talent-intro').nextElementSibling).toBe(note);
  await expect(note.nextElementSibling).toBe(canvas.getByTestId('talent-penlight'));
  const size = (element: Element) => Number.parseFloat(getComputedStyle(element).fontSize);
  await expect(size(note)).toBeLessThan(size(canvas.getByTestId('talent-intro')));
  const hero = canvas.getByTestId('talent-hero');
  await expect(hero.scrollWidth).toBeLessThanOrEqual(hero.clientWidth);
};

/**
 * Fuwawa shares a channel with Mococo, so they aren't each other's collab partner (#541):
 * the intro names the next one, and the note under it says why.
 */
export const SharedChannel: Story = {
  args: {
    name: 'フワワ・アビスガード',
    intro: introOf('ja', 'fuwawa-abyssgard', {
      direction: FUWAWA_DIRECTION,
      partner: { name: '古石ビジュー', sessions: 190 },
    }),
    introNote: introNoteOf('ja', 'fuwawa-abyssgard'),
    penlight: '公式ペンライト：ライトブルー（hololive\u00a07th\u00a0fes.）',
    celebration: '次の記念日　デビュー4周年、7月31日（あと240日）',
    channel: CHANNEL,
    stats: sharedStats('ja'),
  },
  play: async ({ canvasElement }) => {
    await expectTwoLines(canvasElement);
    await expectIntroNote(
      canvasElement,
      'モココ・アビスガードとは同じチャンネルで活動しているため、コラボの回数に含めていません。',
    );
  },
};

/** Mococo's, on the narrowest phone, with the note on whose videos they are under the numbers. */
export const SharedChannelOnAPhone: Story = {
  globals: { viewport: { value: 'mobile1' } },
  args: {
    ...SharedChannel.args,
    name: 'モココ・アビスガード',
    intro: introOf('ja', 'mococo-abyssgard', {
      partner: { name: '古石ビジュー', sessions: 182 },
    }),
    introNote: introNoteOf('ja', 'mococo-abyssgard'),
    penlight: '公式ペンライト：ライトピンク（hololive\u00a07th\u00a0fes.）',
  },
  play: async ({ canvasElement }) => {
    await expectTwoLines(canvasElement);
    await expectIntroNote(
      canvasElement,
      'フワワ・アビスガードとは同じチャンネルで活動しているため、コラボの回数に含めていません。',
    );
    await expect(within(canvasElement).getByTestId('talent-stat-row-channel-note')).toBeVisible();
  },
};

/** The same in English: one note for both pages. */
export const SharedChannelInEnglish: Story = {
  args: {
    ...ENGLISH_CELEBRATION,
    name: 'Fuwawa Abyssgard',
    intro: introOf('en', 'fuwawa-abyssgard', {
      direction: FUWAWA_DIRECTION,
      partner: { name: 'Koseki Bijou', sessions: 190 },
    }),
    introNote: introNoteOf('en', 'fuwawa-abyssgard'),
    celebration: 'Next celebration: 4th debut anniversary, July 31 in Japan (in 240 days)',
    songs: { label: 'See their songs', href: '/en/talents/fuwawa-abyssgard/music' },
    stats: sharedStats('en'),
  },
  play: async ({ canvasElement }) => {
    await expectTwoLines(canvasElement);
    await expectIntroNote(
      canvasElement,
      "Fuwawa Abyssgard and Mococo Abyssgard share one channel, so streams they do together aren't counted as collabs.",
    );
  },
};

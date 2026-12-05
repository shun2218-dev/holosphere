import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { TalentStatRow } from '@/components/TalentSummary/TalentSummary';
import { TalentTheme } from '@/components/TalentTheme/TalentTheme';
import { PageContainer } from '@/components/ui/PageContainer';
import { TALENTS } from '@/data/hololive';
import { TALENT_PICTURES } from '@/data/talent-pictures';
import { talentTheme } from '@/domain/talent/talent-theme';
import { affiliationParts } from '@/i18n/affiliation-label';
import en from '@/i18n/dictionaries/en.json';

import { CelebrationLocalTime } from './CelebrationLocalTime';
import { TalentHero } from './TalentHero';

/** As on the talent page: the colours of the talent with this name. */
const themeOf = (name: string) =>
  talentTheme(TALENTS.find((talent) => [talent.nameJp, talent.name].includes(name))?.color ?? '');

const meta = {
  title: 'Talent/TalentHero',
  component: TalentHero,
  parameters: { layout: 'fullscreen', nextjs: { appDirectory: true } },
  args: {
    name: 'さくらみこ',
    branch: { label: 'JP', href: '/ja/branches/jp' },
    unit: '0期生',
    debut: '2018年8月1日デビュー',
    penlight: '公式ペンライト: ライトピンク（hololive\u00a07th\u00a0fes.）',
    back: { label: 'タレント一覧に戻る', href: '/ja/talents' },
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
    // Plain text in the page's muted colour, never in the penlight's.
    const penlight = canvas.getByTestId('talent-penlight');
    await expect(penlight).toHaveTextContent('公式ペンライト: ライトピンク（hololive 7th fes.）');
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
    branch: { label: 'EN', href: '/ja/branches/en' },
    unit: 'Promise',
    debut: '2021年8月23日デビュー',
    penlight: null,
    songs: { label: '歌った曲を見る', href: '/ja/talents/tsukumo-sana/music' },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByTestId('talent-penlight')).toBeNull();
    const facts = canvas.getByText(/デビュー/);
    await expect(facts.nextElementSibling).toBe(
      canvas.getByTestId('talent-songs-link').parentElement,
    );
  },
};

/** Someone who has left. The fes. shows which list it is from, not that it's current. */
export const OlderFes: Story = {
  args: {
    name: '湊あくあ',
    unit: '2期生',
    debut: '2018年8月8日デビュー',
    penlight: '公式ペンライト: ライトピンク（hololive\u00a05th\u00a0fes.）',
    songs: { label: '歌った曲を見る', href: '/ja/talents/minato-aqua/music' },
  },
};

/** Nothing is cut off, and the colour and the fes. are each on one line. */
const wrapsBetweenParts: Story['play'] = async ({ canvasElement }) => {
  const canvas = within(canvasElement);
  const text = canvas.getByTestId('talent-penlight').firstChild as Text;
  const end = text.data.search(/ ?[(（]/);
  for (const [from, to] of [
    [text.data.indexOf(': ') + 2, end],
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
    unit: 'holoX',
    debut: '2021年11月30日デビュー',
    penlight: '公式ペンライト: ライトグリーン（hololive\u00a07th\u00a0fes.）',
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
    branch: { label: 'JP', href: '/en/branches/jp' },
    unit: 'Gen 1',
    debut: 'Debuted June 1, 2018',
    penlight: 'Official penlight: Light green (hololive\u00a07th\u00a0fes.)',
    back: { label: 'Back to talents', href: '/en/talents' },
    songs: { label: 'See their songs', href: '/en/talents/aki-rosenthal/music' },
  },
  play: wrapsBetweenParts,
};

/** A new talent with no videos, songs, pictures or penlight colour. */
export const NewTalent: Story = {
  args: {
    name: '熱千めら',
    unit: affiliationParts('asobimawaritai', 'ja').unit,
    debut: '2026年9月24日デビュー',
    penlight: null,
    songs: null,
    art: [],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('talent-branch-link').parentElement).toHaveTextContent(
      'JP アソビ★まわり隊！2026年9月24日デビュー',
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
    unit: affiliationParts('asobimawaritai', 'ja').unit,
    unitHref: '/ja/talents?group=asobimawaritai',
    debut: '2026年9月24日デビュー',
    penlight: null,
    celebration: '次のお祝い　誕生日、4月16日（あと133日）',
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
          { label: '自分の配信', value: '15', unit: '本' },
          { label: 'ほかへの出演', value: '9', unit: '本' },
        ]}
        note="いま見られる再生数は2026年12月4日の分だけです。2日分の再生数がそろうと、増えた数を出します。"
      />
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('talent-unit-link')).toHaveAttribute(
      'href',
      '/ja/talents?group=asobimawaritai',
    );
    await expect(canvas.getByTestId('talent-songs-link')).toHaveAttribute('href', '#songs');
    await expect(canvas.getByTestId('talent-songs-link')).toHaveTextContent('歌枠を見る（2本）');
    await expect(canvas.getByTestId('talent-stat-row-note')).toBeVisible();
    const hero = canvas.getByTestId('talent-hero');
    await expect(hero.scrollWidth).toBeLessThanOrEqual(hero.clientWidth);
  },
};

/** The longest generation name in Japanese, on the narrowest phone. */
export const LongGenerationOnAPhone: Story = {
  globals: { viewport: { value: 'mobile1' } },
  args: { ...NewTalent.args, name: '百灯キョーコ', debut: '2026年9月25日デビュー' },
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
    branch: { label: 'JP', href: '/en/branches/jp' },
    unit: affiliationParts('asobimawaritai', 'en').unit,
    debut: 'Debuted September 25, 2026',
    back: { label: 'Back to talents', href: '/en/talents' },
  },
  play: async ({ canvasElement }) => {
    const hero = within(canvasElement).getByTestId('talent-hero');
    await expect(hero).toHaveTextContent('ASOBI★MAWARI-TAI!');
    await expect(hero.scrollWidth).toBeLessThanOrEqual(hero.clientWidth);
  },
};

/**
 * An EN talent in English: the branch is said once, "EN Justice", not
 * "EN, EN Justice" (#431). The branch is still the link.
 */
export const EnglishBranchSaidOnce: Story = {
  args: {
    name: 'Elizabeth Rose Bloodflame',
    branch: { label: affiliationParts('en_justice', 'en').branch, href: '/en/branches/en' },
    unit: affiliationParts('en_justice', 'en').unit,
    debut: 'Debuted June 22, 2024',
    penlight: null,
    back: { label: 'Back to talents', href: '/en/talents' },
    songs: { label: 'See their songs', href: '/en/talents/elizabeth-rose-bloodflame/music' },
    art: [],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const link = canvas.getByTestId('talent-branch-link');
    await expect(link).toHaveTextContent('EN');
    await expect(link.parentElement).toHaveTextContent('EN JusticeDebuted June 22, 2024');
    await expect(link.parentElement?.textContent?.match(/EN/g)).toHaveLength(1);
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
    celebration: '次のお祝い　誕生日、3月5日（あと92日）',
    channel: CHANNEL,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const line = canvas.getByTestId('talent-celebration');
    // The ideographic space is kept, so the label stands apart as in the design.
    await expect(line.textContent).toBe('次のお祝い　誕生日、3月5日（あと92日）');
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

/** Their birthday is today. */
export const BirthdayToday: Story = {
  args: {
    celebration: '次のお祝い　誕生日とデビュー9周年、3月22日（今日）',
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
    celebration: '次のお祝い　誕生日、3月5日（あと92日）',
    channel: CHANNEL,
    stats: (
      <TalentStatRow
        label="主な数字"
        stats={[
          { label: '90日の再生', value: '+1,203', unit: '万' },
          { label: '自分の配信', value: '1,987', unit: '本' },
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
    unit: affiliationParts('asobimawaritai', 'ja').unit,
    debut: '2026年9月24日デビュー',
    penlight: null,
    celebration: '次のお祝い　誕生日、6月13日（あと192日）',
    songs: null,
    channel: { ...CHANNEL, label: 'YouTubeチャンネルを開く' },
    art: [],
    portrait: SOPIA ? { videoId: SOPIA.videoId, crop: SOPIA.crop } : null,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('talent-hero-portrait')).toBeInTheDocument();
    const channel = canvas.getByTestId('talent-channel-link');
    await expect(channel).not.toHaveStyle({ backgroundColor: 'rgba(0, 0, 0, 0)' });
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
  branch: { label: 'hololive JP', href: '/en/branches/jp' },
  unit: 'Gen 3',
  debut: 'Debuted July 17, 2019',
  penlight: 'Official penlight: Light blue (hololive 7th fes.)',
  celebration: 'Next celebration: birthday, January 12 in Japan (in 39 days)',
  back: { label: 'Back to talents', href: '/en/talents' },
  songs: { label: 'See their songs', href: '/en/talents/pekora/music' },
  channel: { ...CHANNEL, label: 'YouTube channel', newTab: '(opens in a new tab)' },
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

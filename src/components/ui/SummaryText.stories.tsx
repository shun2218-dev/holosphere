import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { pickSongHero } from '@/domain/song/song-hero';
import { buildBranchSummary } from '@/domain/summary/branch-summary';
import { buildHomeSummary } from '@/domain/summary/home-summary';
import { buildSongSummary } from '@/domain/summary/song-summary';
import type { MusicVideo } from '@/domain/video/music';
import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';
import { formatCount } from '@/utils/format';

import { PageHeader } from './PageHeader';
import { SummaryText } from './SummaryText';

const number = (lang: string) => (value: number) => new Intl.NumberFormat(lang).format(value);

/** A song video, as the song page has them. */
const video = (id: string, more: Partial<MusicVideo> = {}): MusicVideo => ({
  id,
  title: id,
  hostId: 'hoshimachi-suisei',
  participantIds: ['hoshimachi-suisei'],
  startedAt: '2024-03-22T12:00:00Z',
  durationMin: 4,
  kind: 'solo',
  tags: ['dance', 'ビビデバ'],
  viewCount: 1_000,
  likeCount: null,
  commentCount: null,
  ...more,
});

const NAMES: Record<string, string> = {
  'hoshimachi-suisei': '星街すいせい',
  miko: 'さくらみこ',
};

const songSummary = (title: string, videos: MusicVideo[], talents: number, lang: 'ja' | 'en') =>
  buildSongSummary(
    title,
    videos,
    pickSongHero(videos),
    talents,
    (lang === 'ja' ? ja : en).summary.song,
    {
      number: number(lang),
      date: (iso) =>
        new Intl.DateTimeFormat(lang, { year: 'numeric', month: 'long', day: 'numeric' }).format(
          new Date(iso),
        ),
      views: (value) => formatCount(value, lang),
      name: ({ hostId }) => NAMES[hostId] ?? hostId,
    },
    lang,
  );

/** ビビデバ (HU-song boards): 52 videos by 33 people, 31 of them dance covers. */
const BIBBIDIBA = [
  video('first', { tags: ['original', 'ビビデバ'], viewCount: 190_000_000 }),
  ...Array.from({ length: 31 }, (_, index) =>
    video(`dance-${index}`, { startedAt: '2024-06-01T00:00:00Z' }),
  ),
  ...Array.from({ length: 20 }, (_, index) =>
    video(`cover-${index}`, { tags: ['cover', 'ビビデバ'], startedAt: '2024-07-01T00:00:00Z' }),
  ),
];

const meta = {
  title: 'UI/SummaryText',
  component: SummaryText,
  args: { summary: songSummary('ビビデバ', BIBBIDIBA, 33, 'ja') },
} satisfies Meta<typeof SummaryText>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The sentence as a song's page sets it: 16px, 18px from lg, at most 30em. */
const inSentence: NonNullable<Story['decorators']> = [
  (Story) => (
    <div className="p-5 md:p-10">
      <p className="max-w-[30em] leading-[1.7] lg:text-lg" data-testid="summary">
        <Story />
      </p>
    </div>
  ),
];

/** A song's page (HU-song): the kind most videos are, and the first is the most viewed. */
export const Song: Story = {
  decorators: inSentence,
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelector('br')).toBeNull();
    await expect(within(canvasElement).getByTestId('summary')).toHaveTextContent(
      'ビビデバには、ホロライブの33人による動画が52本あり、そのうち31本が踊ってみたです。最初に投稿したのは星街すいせい（2024年3月22日）で、その動画がいちばん見られています（1.9億回）。',
    );
  },
};

/** Two sentences on two lines, as on a talent's page (#540). The song's stay on one. */
export const TwoLines: Story = {
  decorators: inSentence,
  args: {
    summary: [
      { text: 'さくらみこ', nowrap: true },
      { text: 'は、0期生のタレントです。' },
      { text: '', lineBreak: true },
      { text: '2026年', nowrap: true },
      { text: 'の動画は、ゲームがいちばん多いです。' },
    ],
  },
  play: async ({ canvasElement }) => {
    const summary = within(canvasElement).getByTestId('summary');
    await expect(summary.querySelectorAll('br')).toHaveLength(1);
    await expect(summary.innerText).toBe(
      'さくらみこは、0期生のタレントです。\n2026年の動画は、ゲームがいちばん多いです。',
    );
  },
};

/** A song with one video, in its own words. */
export const SongWithOneVideo: Story = {
  decorators: inSentence,
  args: {
    summary: songSummary(
      '星をみる少女',
      [video('one', { tags: ['original', '星をみる少女'], startedAt: '2026-06-29T03:00:00Z' })],
      1,
      'ja',
    ),
  },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTestId('summary')).toHaveTextContent(
      'HoloSphere にある星をみる少女の動画は、まだ星街すいせいが2026年6月29日に公開したオリジナル曲の1本だけです。',
    );
  },
};

/**
 * The narrowest phone, in English, with a long title: the title wraps, the date and
 * the count stay whole, and nothing runs off the screen.
 */
export const LongTitleOnANarrowPhone: Story = {
  decorators: inSentence,
  globals: { viewport: { value: 'mobile1' } },
  args: {
    summary: songSummary(
      'Unbreakable Ultra Long Song Title That Never Seems To End (Remix)',
      [video('a', { hostId: 'miko' }), video('b', { startedAt: '2025-01-01T00:00:00Z' })],
      2,
      'en',
    ),
  },
  play: async ({ canvasElement }) => {
    const summary = within(canvasElement).getByTestId('summary');
    await expect(summary.scrollWidth).toBeLessThanOrEqual(summary.clientWidth);
    const date = [...summary.querySelectorAll('span')].find(
      (span) => span.textContent === '(March 22, 2024),',
    );
    await expect(date?.getClientRects()).toHaveLength(1);
    // The brackets stay with what they hold.
    const views = [...summary.querySelectorAll('span')].find(
      (span) => span.textContent === '(1,000 views).',
    );
    await expect(views?.getClientRects()).toHaveLength(1);
  },
};

/**
 * The 「。」 after a whole part never starts a line: at every width from a small
 * phone to a narrow tablet (264–271px and 519–528px put it right at the edge),
 * it is on the same line as the 「）」 before it.
 */
export const PunctuationStaysWithItsPart: Story = {
  decorators: [
    (Story) => (
      <div className="p-5">
        <p className="leading-[1.7]" data-testid="summary" style={{ width: 264 }}>
          <Story />
        </p>
      </div>
    ),
  ],
  args: { summary: songSummary('ビビデバ', BIBBIDIBA, 33, 'ja') },
  play: async ({ canvasElement }) => {
    const summary = within(canvasElement).getByTestId('summary');
    // Every 「）」 directly followed by 「。」 or 「、」, as text-node ranges.
    const pairs = () => {
      const found: [Range, Range][] = [];
      const walker = document.createTreeWalker(summary, NodeFilter.SHOW_TEXT);
      const nodes: Text[] = [];
      while (walker.nextNode()) nodes.push(walker.currentNode as Text);
      const chars = nodes.flatMap((node) =>
        [...(node.textContent ?? '')].map((_, offset) => ({ node, offset })),
      );
      chars.forEach((char, index) => {
        const next = chars[index + 1];
        if (!next) return;
        const a = char.node.textContent?.[char.offset];
        const b = next.node.textContent?.[next.offset];
        if (a !== '）' || (b !== '。' && b !== '、')) return;
        const range = (at: { node: Text; offset: number }) => {
          const r = document.createRange();
          r.setStart(at.node, at.offset);
          r.setEnd(at.node, at.offset + 1);
          return r;
        };
        found.push([range(char), range(next)]);
      });
      return found;
    };
    for (const width of [
      ...Array.from({ length: 8 }, (_, i) => 264 + i),
      ...Array.from({ length: 10 }, (_, i) => 519 + i),
      320,
      390,
    ]) {
      summary.style.width = `${width}px`;
      const found = pairs();
      await expect(found.length).toBeGreaterThan(0);
      for (const [close, mark] of found) {
        await expect(Math.round(mark.getBoundingClientRect().top)).toBe(
          Math.round(close.getBoundingClientRect().top),
        );
      }
    }
    summary.style.width = '264px';
  },
};

/** A branch (HU-pages-sp), as its page puts it under the name. */
export const BranchUnderTheName: Story = {
  decorators: [
    (Story) => (
      <div className="p-5 md:p-10">
        <PageHeader title="hololive JP" intro={<Story />} />
      </div>
    ),
  ],
  args: {
    summary: buildBranchSummary(
      'JP',
      [
        { talentId: 'a', generation: 'gen0' },
        { talentId: 'b', generation: 'gen1' },
        { talentId: 'c', generation: 'asobimawaritai' },
      ],
      (id) => ({ a: '2017-09-07', b: '2018-06-01', c: '2026-09-24' })[id],
      (generation) =>
        ({ gen0: '0期生', gen1: '1期生', asobimawaritai: 'アソビ★まわり隊！' })[
          generation as 'gen0'
        ] ?? generation,
      ja.summary.branch,
      number('ja'),
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { level: 1 })).toHaveTextContent('hololive JP');
    await expect(canvasElement).toHaveTextContent(
      'hololive JP では、0期生から2026年デビューのアソビ★まわり隊！まで、3グループの3人のタレントが活動しています。',
    );
  },
};

/** The home page's line, under the number links, in English. */
export const Home: Story = {
  decorators: [
    (Story) => (
      <div className="p-5 md:p-10">
        <p className="text-[15px] text-muted leading-[1.8]">
          <Story />
        </p>
      </div>
    ),
  ],
  args: { summary: buildHomeSummary(en.summary.home, 2949, number('en')) },
};

/** Nothing to say (no songs yet): nothing is rendered. */
export const Empty: Story = {
  decorators: inSentence,
  args: { summary: buildHomeSummary(ja.summary.home, 0, number('ja')) },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTestId('summary')).toBeEmptyDOMElement();
  },
};

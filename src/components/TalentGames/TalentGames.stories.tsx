import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { tagPath } from '@/domain/tag/tag-url';
import type { GameWithVideo, TalentGameList } from '@/domain/talent/talent-games';
import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';

import { TalentGames } from './TalentGames';

const game = (
  tag: string,
  count: number,
  id: string,
  title: string,
  startedAt: string,
  durationMin: number,
): GameWithVideo => ({ tag, count, video: { id, title, startedAt, durationMin } });

/** Four of 兎田ぺこら's games, as in the design. */
const TOP: GameWithVideo[] = [
  game(
    'Minecraft',
    327,
    'hY_eoC2wGNQ',
    '【#ホロマイクラ人狼RPG】マイクラで人狼するぞおおおおおおおおおお！！！！！ぺこ！',
    '2026-09-16T11:00:00.000Z',
    190,
  ),
  game(
    'Dragon Quest XI S',
    35,
    '2Y0BoW1U56A',
    '#2【ドラゴンクエスト11S】人を恨んじゃ いけないよ。ぺこ！',
    '2026-08-22T11:00:00.000Z',
    302,
  ),
  game(
    'SEKIRO',
    21,
    '7h1PSn3Tdeo',
    '#7【SEKIRO】最終回から逃げないSEKIRO',
    '2026-10-22T11:00:00.000Z',
    271,
  ),
  game(
    'Pokémon Scarlet and Violet',
    18,
    'QI3P6kkIUeg',
    '【ポケモンSV】ホロメンとポケモン勝負したいし！！！！！！！！ぺこ！',
    '2026-12-25T11:00:00.000Z',
    200,
  ),
];

const GAMES: TalentGameList = {
  top: TOP,
  others: [
    { tag: 'Mario Kart 8 Deluxe', count: 59 },
    { tag: 'ARK: Survival Evolved', count: 47 },
    { tag: 'ELDEN RING', count: 36 },
    { tag: 'RUST', count: 33 },
  ],
};

const meta = {
  title: 'Talent/TalentGames',
  component: TalentGames,
  parameters: { layout: 'fullscreen' },
  args: {
    headingId: 'games-heading',
    labels: ja.talent.games,
    locale: 'ja' as const,
    today: '2027-01-02',
    games: GAMES,
  },
  decorators: [
    (Story) => (
      <div className="p-5 md:p-10">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof TalentGames>;

export default meta;
type Story = StoryObj<typeof meta>;

/** How many cards are in the first row. */
const columnsOf = (canvasElement: HTMLElement) => {
  const cards = [...within(canvasElement).getByTestId('top-games').children];
  const [first] = cards.map((card) => card.getBoundingClientRect().top);
  return cards.filter((card) => card.getBoundingClientRect().top === first).length;
};

/** Every link is at least 44px each way, and nothing is wider than the page. */
const checkSizes = async (canvasElement: HTMLElement) => {
  for (const link of within(canvasElement).getAllByRole('link')) {
    const box = link.getBoundingClientRect();
    await expect(box.height).toBeGreaterThanOrEqual(44);
    await expect(box.width).toBeGreaterThanOrEqual(44);
  }
  const section = within(canvasElement).getByTestId('talent-games');
  await expect(section.scrollWidth).toBeLessThanOrEqual(section.clientWidth);
};

/** Four in a row from `lg`, 2 × 2 below. */
export const Populated: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(columnsOf(canvasElement)).toBe(window.innerWidth >= 1024 ? 4 : 2);
    await expect(canvas.getByTestId('top-game-Minecraft')).toHaveAttribute(
      'href',
      tagPath('ja', 'Minecraft'),
    );
    await expect(canvas.getByTestId('game-video-hY_eoC2wGNQ')).toHaveTextContent(
      '2026年9月16日・3時間10分',
    );
    await expect(
      within(canvas.getByRole('list', { name: 'ほかのゲーム' })).getAllByRole('link'),
    ).toHaveLength(4);
    await checkSizes(canvasElement);
    // The picture belongs to the video's link, though the name is between them.
    const picture = canvas.getByTestId('video-art-hY_eoC2wGNQ').getBoundingClientRect();
    const hit = document.elementFromPoint(
      picture.left + picture.width / 2,
      picture.top + picture.height / 2,
    );
    await expect(hit).toBe(canvas.getByTestId('game-video-hY_eoC2wGNQ'));
  },
};

/** 2 × 2 on a phone. */
export const PopulatedOnAPhone: Story = {
  globals: { viewport: { value: 'mobile1' } },
  play: async ({ canvasElement }) => {
    await expect(columnsOf(canvasElement)).toBe(2);
    await checkSizes(canvasElement);
  },
};

/** Two games are two cards, as wide as when there are four. */
export const TwoGames: Story = {
  args: { games: { top: TOP.slice(0, 2), others: [] } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const list = canvas.getByTestId('top-games');
    await expect(list.children).toHaveLength(2);
    await expect(list.children[0].clientWidth).toBeLessThan(
      list.clientWidth / (window.innerWidth >= 1024 ? 4 : 2),
    );
    await expect(canvas.queryByText('ほかのゲーム')).toBeNull();
  },
};

/** One video of one game, from this year: no year in its date. */
export const OneGame: Story = {
  args: {
    games: {
      top: [game('RUST', 1, 'missing-1', '【RUST】初日', '2027-01-01T03:00:00.000Z', 0)],
      others: [],
    },
  },
  play: async ({ canvasElement }) => {
    const item = within(canvasElement).getByRole('listitem');
    await expect(item).toHaveTextContent(/RUST\s*1本\s*【RUST】初日\s*1月1日$/);
  },
};

/** Long names break inside their column; a title stops after two lines. */
export const LongNamesOnAPhone: Story = {
  globals: { viewport: { value: 'mobile1' } },
  args: {
    games: {
      top: [
        game(
          'ホロライブ大運動会2026〜秋の陣〜ぺこらんど特設ステージ大決戦スペシャル',
          1203,
          'missing-2',
          'とてつもなく長いタイトルの配信です！ここから先は枠の外にはみ出してはいけません'.repeat(
            2,
          ),
          '2026-10-22T11:00:00.000Z',
          721,
        ),
        game(
          'TheLegendOfZeldaTearsOfTheKingdomWithoutAnySpaces',
          12,
          'missing-3',
          'ANextremelyLongWordWithoutAnySpacesThatMustStillWrapInsideItsColumn',
          '2026-10-21T11:00:00.000Z',
          60,
        ),
      ],
      others: [
        {
          tag: 'モンスターハンターワールド：アイスボーン マスターエディション 特別版',
          count: 1200,
        },
        { tag: 'AnotherExtremelyLongGameNameWithoutAnySpacesInIt', count: 3 },
      ],
    },
  },
  play: async ({ canvasElement }) => {
    await checkSizes(canvasElement);
    const title = within(canvasElement).getByTestId('game-video-missing-2')
      .firstElementChild as HTMLElement;
    await expect(title.clientHeight).toBeLessThanOrEqual(40);
    for (const card of within(canvasElement).getByTestId('top-games').children) {
      await expect(card.scrollWidth).toBeLessThanOrEqual(card.clientWidth);
    }
  },
};

/** Only Shorts, or only videos shown above: names without pictures, and no 「ほかの」. */
export const NoStreamToShow: Story = {
  args: { games: { top: [], others: GAMES.others.slice(2) } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('list', { name: 'よく遊ぶゲーム' })).toBeVisible();
    await expect(canvas.queryByText('ほかのゲーム')).toBeNull();
  },
};

/** No game yet: one line. */
export const Empty: Story = {
  args: { games: { top: [], others: [] } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { level: 2 })).toHaveTextContent('よく遊ぶゲーム');
    await expect(canvas.getByText('ゲームの配信はまだありません。')).toBeVisible();
  },
};

export const EmptyEnglish: Story = {
  args: { games: { top: [], others: [] }, locale: 'en' as const, labels: en.talent.games },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { level: 2 })).toHaveTextContent(
      'Games they play most',
    );
    await expect(canvas.getByText('No game streams yet.')).toBeVisible();
  },
};

export const English: Story = {
  args: { labels: en.talent.games, locale: 'en' as const },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('top-game-Minecraft')).toHaveTextContent(
      'Minecraft 327 videos',
    );
    await expect(canvas.getByTestId('game-video-hY_eoC2wGNQ')).toHaveTextContent(
      'Sep 16, 2026 · 3h 10m',
    );
    await expect(canvas.getByRole('list', { name: 'Other games' })).toBeVisible();
  },
};

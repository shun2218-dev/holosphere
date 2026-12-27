import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { tagPath } from '@/domain/tag/tag-url';
import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';

import { TalentGames } from './TalentGames';

const meta = {
  title: 'Talent/TalentGames',
  component: TalentGames,
  parameters: { layout: 'fullscreen' },
  args: {
    headingId: 'games-heading',
    labels: ja.talent.games,
    locale: 'ja' as const,
    // Not in order: the component puts the most first.
    games: [
      { tag: 'Minecraft', count: 68 },
      { tag: '公式', count: 52 },
      { tag: 'MUSIC SPACE', count: 51 },
      { tag: 'テトリス99', count: 87 },
      { tag: 'Apex Legends', count: 32 },
      { tag: 'Mario Kart 8 Deluxe', count: 26 },
    ],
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

export const Populated: Story = {
  play: async ({ canvasElement }) => {
    const links = within(canvasElement).getAllByRole('link');
    // Each link is the name and its count.
    await expect(links.map((link) => link.textContent)).toEqual([
      'テトリス9987本',
      'Minecraft68本',
      '公式52本',
      'MUSIC SPACE51本',
      'Apex Legends32本',
      'Mario Kart 8 Deluxe26本',
    ]);
    await expect(links[0]).toHaveAttribute('href', tagPath('ja', 'テトリス99'));
  },
};

/**
 * On a phone, each count stays on the line of its name, and every link is at least
 * 44px each way, even 「公式」.
 */
export const PopulatedOnAPhone: Story = {
  globals: { viewport: { value: 'mobile1' } },
  play: async ({ canvasElement }) => {
    for (const link of within(canvasElement).getAllByRole('link')) {
      const [name, count] = [link.firstElementChild, link.lastElementChild] as HTMLElement[];
      const nameBox = name.getBoundingClientRect();
      const countBox = count.getBoundingClientRect();
      await expect(countBox.left).toBeGreaterThanOrEqual(nameBox.right);
      const box = link.getBoundingClientRect();
      await expect(box.height).toBeGreaterThanOrEqual(44);
      await expect(box.width).toBeGreaterThanOrEqual(44);
    }
  },
};

export const OneGame: Story = {
  args: { games: [{ tag: 'Minecraft', count: 1 }] },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('listitem')).toHaveTextContent('Minecraft1本');
  },
};

/** A tag longer than a phone's line breaks inside itself; nothing leaves the page. */
export const LongTagOnAPhone: Story = {
  globals: { viewport: { value: 'mobile1' } },
  args: {
    games: [
      {
        tag: 'ホロライブ大運動会2026〜秋の陣〜ぺこらんど特設ステージ大決戦スペシャル',
        count: 1203,
      },
      { tag: 'TheLegendOfZeldaTearsOfTheKingdomWithoutAnySpaces', count: 12 },
      { tag: 'Minecraft', count: 3 },
    ],
  },
  play: async ({ canvasElement }) => {
    const list = canvasElement.querySelector('ul') as HTMLElement;
    await expect(list.scrollWidth).toBeLessThanOrEqual(list.clientWidth);
    await expect(within(canvasElement).getAllByRole('listitem')[0]).toHaveTextContent('1,203本');
  },
};

/** No known game or topic: one line. */
export const Empty: Story = {
  args: { games: [] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { level: 2 })).toHaveTextContent(
      'よく配信するゲームとトピック',
    );
    await expect(
      canvas.getByText('ゲームやトピックが確認できた動画はまだありません。'),
    ).toBeVisible();
  },
};

export const EmptyEnglish: Story = {
  args: { games: [], locale: 'en' as const, labels: en.talent.games },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { level: 2 })).toHaveTextContent(
      'Games and topics they play most',
    );
    await expect(canvas.getByText('No videos with a known game or topic yet.')).toBeVisible();
  },
};

export const English: Story = {
  args: { labels: en.talent.games, locale: 'en' as const },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getAllByRole('listitem')[0]).toHaveTextContent(
      'テトリス9987 videos',
    );
  },
};

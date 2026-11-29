import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { buildWordCloudLayout, type TermFrequency } from '@/domain/talent/word-cloud';

import { WordCloud } from './WordCloud';

const SAMPLE: TermFrequency[] = [
  { term: 'minecraft', lang: 'en', count: 48 },
  { term: 'マイクラ', lang: 'ja', count: 41 },
  { term: 'karaoke', lang: 'en', count: 33 },
  { term: '歌枠', lang: 'ja', count: 30 },
  { term: 'apex', lang: 'en', count: 26 },
  { term: 'お絵かき', lang: 'ja', count: 21 },
  { term: 'collab', lang: 'en', count: 18 },
  { term: 'asmr', lang: 'en', count: 16 },
  { term: 'ホラー', lang: 'ja', count: 14 },
  { term: 'main', lang: 'id', count: 12 },
  { term: 'superchat', lang: 'en', count: 10 },
  { term: '雑談', lang: 'ja', count: 9 },
  { term: 'valorant', lang: 'en', count: 7 },
  { term: '誕生日', lang: 'ja', count: 5 },
];

const meta = {
  title: 'Visualizations/WordCloud',
  component: WordCloud,
  parameters: { layout: 'fullscreen' },
  decorators: [
    (Story) => (
      <div style={{ color: '#e5e7eb', background: '#0b1226', padding: 24, maxWidth: 820 }}>
        <Story />
      </div>
    ),
  ],
  args: { layout: buildWordCloudLayout(SAMPLE) },
} satisfies Meta<typeof WordCloud>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('word-cloud')).toBeInTheDocument();
    await expect(canvas.getByRole('img', { name: /word cloud/i })).toBeInTheDocument();
  },
};

export const Empty: Story = {
  args: { layout: buildWordCloudLayout([]) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('word-cloud-empty')).toBeInTheDocument();
  },
};

/** A single term, in none of the known languages. */
export const SingleOtherTerm: Story = {
  args: { layout: buildWordCloudLayout([{ term: '한국어', lang: 'other', count: 1 }]) },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTestId('word-cloud')).toHaveTextContent('한국어');
  },
};

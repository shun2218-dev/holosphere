import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';

import { LIST_PAGE } from './list-page';
import { PageHeader } from './PageHeader';
import { SectionTitle } from './SectionTitle';

const meta = {
  title: 'UI/SectionTitle',
  component: SectionTitle,
  parameters: { layout: 'fullscreen' },
  args: { section: 'music', locale: 'ja', label: ja.music.title },
} satisfies Meta<typeof SectionTitle>;

export default meta;
type Story = StoryObj<typeof meta>;

const PHONE = { viewport: { value: 'mobile1' } };

/** The four titles, each in the row it is made for. */
const four = (locale: 'ja' | 'en') => {
  const dict = locale === 'ja' ? ja : en;
  const labels = {
    music: dict.music.title,
    talents: dict.talents.heading,
    lives: dict.lives.title,
    tags: dict.tags.title,
  };
  return (
    <main className={LIST_PAGE}>
      {(['music', 'talents', 'lives', 'tags'] as const).map((section) => (
        <PageHeader
          key={section}
          title={<SectionTitle section={section} locale={locale} label={labels[section]} />}
        />
      ))}
    </main>
  );
};

/** The Japanese site: a large English word, and the Japanese one small beside it. */
export const Japanese: Story = {
  render: () => four('ja'),
  play: async ({ canvasElement }) => {
    const titles = within(canvasElement).getAllByRole('heading', { level: 1 });
    await expect(titles.map((it) => it.textContent)).toEqual([
      'Music 楽曲',
      'Talents タレント',
      'Lives ライブ',
      'Tags タグ',
    ]);
    // The row is as high as with any other title.
    const height = window.innerWidth < 768 ? 46 : 68;
    for (const title of titles) await expect(title.getBoundingClientRect().height).toBe(height);
  },
};

export const JapanesePhone: Story = { ...Japanese, globals: PHONE };

/** The English site: the same typeface, one word. */
export const English: Story = {
  render: () => four('en'),
  play: async ({ canvasElement }) => {
    const titles = within(canvasElement).getAllByRole('heading', { level: 1 });
    await expect(titles.map((it) => it.textContent)).toEqual(['Music', 'Talents', 'Lives', 'Tags']);
  },
};

export const EnglishPhone: Story = { ...English, globals: PHONE };

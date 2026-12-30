import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { TalentTheme } from '@/components/TalentTheme/TalentTheme';
import { TALENTS } from '@/data/hololive';
import { talentTheme } from '@/domain/talent/talent-theme';
import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';

import { SiteFooter, type SiteFooterLabels } from './SiteFooter';

/** The labels the layout passes, from one dictionary. */
const labelsOf = (dict: typeof ja): SiteFooterLabels => ({
  disclaimer: dict.meta.siteDisclaimer,
  linksAria: dict.footer.linksAria,
  home: dict.nav.home,
  music: dict.nav.music,
  talents: dict.nav.talents,
  lives: dict.nav.lives,
  tags: dict.nav.tags,
});

const colorOf = (id: string) => TALENTS.find((talent) => talent.id === id)?.color ?? '';

const meta = {
  title: 'Site/SiteFooter',
  component: SiteFooter,
  parameters: { layout: 'fullscreen', nextjs: { appDirectory: true } },
  args: { lang: 'ja', labels: labelsOf(ja), pathname: '/ja/talents/achichi-mela' },
  decorators: [
    (Story, { parameters }) => (
      <TalentTheme theme={parameters.talentId ? talentTheme(colorOf(parameters.talentId)) : null}>
        <div className="flex min-h-[60vh] flex-col justify-end">
          <Story />
        </div>
      </TalentTheme>
    ),
  ],
} satisfies Meta<typeof SiteFooter>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The Japanese line, the four sections and the other language. */
export const Populated: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('site-disclaimer')).toHaveTextContent(
      'HoloSphere はファンが作った非公式サイトです。カバー株式会社・ホロライブプロダクションとは関係ありません。数字は YouTube の公開データを毎日集計したものです。',
    );
    await expect(canvas.getByTestId('footer-music')).toHaveAttribute('href', '/ja/music');
    // English, with the Japanese word only read out, like the header's (#650).
    for (const [english, word] of [
      ['Music', '楽曲'],
      ['Talents', 'タレント'],
      ['Lives', 'ライブ'],
      ['Tags', 'タグ'],
    ]) {
      await expect(canvas.getByRole('link', { name: `${english} ${word}` })).toBeVisible();
      await expect(canvas.getByText(english)).toHaveAttribute('lang', 'en');
      await expect(canvas.getByText(word).getBoundingClientRect().width).toBe(1);
    }
    // The same page in the other language.
    await expect(canvas.getByRole('link', { name: 'English' })).toHaveAttribute(
      'href',
      '/en/talents/achichi-mela',
    );
    await expect(canvas.queryByRole('link', { name: '日本語' })).toBeNull();
    await expect(canvas.getByTestId('footer-lives')).toHaveAttribute('href', '/ja/lives');
    // No box or background of its own, one rule above.
    const footer = canvas.getByTestId('site-footer');
    await expect(footer).toHaveStyle({ backgroundColor: 'rgba(0, 0, 0, 0)' });
    await expect(footer).toHaveStyle({ borderTopWidth: '1px' });
    for (const link of footer.querySelectorAll('a')) {
      await expect(link.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    }
  },
};

/** The English page. */
export const English: Story = {
  args: { lang: 'en', labels: labelsOf(en), pathname: '/en/talents/elizabeth-rose-bloodflame' },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTestId('site-disclaimer')).toHaveTextContent(
      'HoloSphere is an unofficial fan site, not affiliated with COVER Corporation or hololive production. Numbers are collected daily from public YouTube data.',
    );
  },
};

/** On a talent's page it has their colour behind it, as the page does. */
export const OnATalentPage: Story = {
  parameters: { talentId: 'achichi-mela' },
};

/** The same on a phone: one column, the links on the left and the other language on the right. */
export const OnAPhone: Story = {
  parameters: { talentId: 'achichi-mela' },
  globals: { viewport: { value: 'mobile2' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const music = canvas.getByTestId('footer-music').getBoundingClientRect();
    const english = canvas.getByRole('link', { name: 'English' }).getBoundingClientRect();
    await expect(english.top).toBe(music.top);
    await expect(english.left).toBeGreaterThan(music.right);
  },
};

/**
 * The narrowest phone: the other language moves to its own line rather than overlap the
 * links, and nothing runs off the screen.
 */
export const NarrowPhone: Story = {
  globals: { viewport: { value: 'mobile1' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const footer = canvas.getByTestId('site-footer');
    await expect(footer.scrollWidth).toBeLessThanOrEqual(footer.clientWidth);
    const tags = canvas.getByTestId('footer-tags').getBoundingClientRect();
    const other = canvas.getByRole('link', { name: /^(English|日本語)$/ }).getBoundingClientRect();
    const overlaps =
      other.left < tags.right &&
      other.right > tags.left &&
      other.top < tags.bottom &&
      other.bottom > tags.top;
    await expect(overlaps).toBe(false);
  },
};

/** The same on the English site. */
export const NarrowPhoneEnglish: Story = {
  ...NarrowPhone,
  args: English.args,
};

/** The shell before the page's path is known: the switch goes to the other language's home. */
export const BeforeThePathIsKnown: Story = {
  args: { pathname: '/ja' },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('link', { name: 'English' })).toHaveAttribute(
      'href',
      '/en',
    );
  },
};

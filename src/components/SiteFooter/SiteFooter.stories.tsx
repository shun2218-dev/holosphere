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
  tags: dict.nav.tags,
  language: dict.nav.language,
});

const colorOf = (id: string) => TALENTS.find((talent) => talent.id === id)?.color ?? '';

const meta = {
  title: 'Navigation/SiteFooter',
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

/** The Japanese line, the three sections and the languages, the current one underlined. */
export const Populated: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('site-disclaimer')).toHaveTextContent(
      'HoloSphere はファンが作った非公式サイトです。カバー株式会社・ホロライブプロダクションとは関係ありません。数字は YouTube の公開データを毎日集計したものです。',
    );
    await expect(canvas.getByTestId('footer-music')).toHaveAttribute('href', '/ja/music');
    // The same page in the other language.
    await expect(canvas.getByRole('link', { name: 'English' })).toHaveAttribute(
      'href',
      '/en/talents/achichi-mela',
    );
    await expect(canvas.getByRole('link', { name: '日本語' })).toHaveAttribute(
      'aria-current',
      'true',
    );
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

/** The same on a phone: one column, the links on the left and the languages on the right. */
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
 * The narrowest phone, in English (the longer labels): the languages move to their
 * own line rather than overlap the links, and nothing runs off the screen.
 */
export const NarrowPhone: Story = {
  args: English.args,
  globals: { viewport: { value: 'mobile1' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const footer = canvas.getByTestId('site-footer');
    await expect(footer.scrollWidth).toBeLessThanOrEqual(footer.clientWidth);
    const tags = canvas.getByTestId('footer-tags').getBoundingClientRect();
    const english = canvas.getByRole('link', { name: 'English' }).getBoundingClientRect();
    const overlaps =
      english.left < tags.right &&
      english.right > tags.left &&
      english.top < tags.bottom &&
      english.bottom > tags.top;
    await expect(overlaps).toBe(false);
  },
};

/**
 * On the site, where the footer doesn't read the path: the links say the other
 * language's home until they are used, then go to the same page in that language.
 */
export const BeforeThePathIsKnown: Story = {
  args: { pathname: undefined },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole('link', { name: 'English' })).toHaveAttribute(
      'href',
      '/en',
    );
  },
};

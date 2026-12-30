import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { TodayMark } from '@/components/LiveRow/LiveRow';
import type { LivePerson } from '@/components/LiveTimeline/LiveTimeline';
import { TalentTheme } from '@/components/TalentTheme/TalentTheme';
import { TALENTS } from '@/data/hololive';
import { TALENT_PICTURES } from '@/data/talent-pictures';
import { talentTheme } from '@/domain/talent/talent-theme';
import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';

import { LiveHeader } from './LiveHeader';

const colorOf = (id: string) => TALENTS.find((talent) => talent.id === id)?.color ?? '';

const person = (id: string, name: string): LivePerson => ({
  id,
  name,
  color: colorOf(id),
  picture: TALENT_PICTURES.find((picture) => picture.talentId === id),
  href: `/ja/talents/${id}`,
});

const meta = {
  title: 'Lives/LiveHeader',
  component: LiveHeader,
  args: {
    title: '鷹嶺ルイ1stライブ “REBELLION”',
    date: '2026年12月16日',
    startDate: '2026-12-16',
    venue: 'Kanadevia Hall',
    artist: person('takane-lui', '鷹嶺ルイ'),
    guests: [{ id: null, name: 'すりぃ' }],
    siteUrl: 'https://rebellion.hololivepro.com/',
    labels: ja.lives.detail.header,
  },
  decorators: [
    // As on the page: a solo live is in its artist's colours.
    (Story, { args: { artist } }) => (
      <TalentTheme theme={artist && artist.id !== null ? talentTheme(artist.color) : null}>
        <div className="mx-auto max-w-[1280px] px-5 text-ink md:px-10">
          <Story />
        </div>
      </TalentTheme>
    ),
  ],
} satisfies Meta<typeof LiveHeader>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A solo live: the artist's picture, and a guest from outside the roster, without a link. */
export const Solo: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('talent-theme')).toHaveTextContent(
      `--hs-accent:${talentTheme(colorOf('takane-lui'))?.accent}`,
    );
    await expect(canvas.getByRole('link', { name: '鷹嶺ルイ' })).toHaveAttribute(
      'href',
      '/ja/talents/takane-lui',
    );
    await expect(canvas.queryByRole('link', { name: 'すりぃ' })).toBeNull();
    await expect(canvas.getByRole('link', { name: /特設サイト/ })).toHaveAttribute(
      'target',
      '_blank',
    );
  },
};

/** A fes.: no picture of one person. */
export const Fes: Story = {
  args: {
    title: 'hololive 6th fes. Color Rise Harmony',
    date: 'March 8 – 9, 2025',
    startDate: '2025-03-08',
    venue: 'Makuhari Messe',
    artist: undefined,
    guests: [],
    siteUrl: 'https://hololivesuperexpo2025.hololivepro.com',
    labels: en.lives.detail.header,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByTestId('talent-avatar')).toBeNull();
    await expect(canvas.queryByText('Guests')).toBeNull();
  },
};

/** On a day with a show, the date says so in words (#660). */
export const Today: Story = {
  args: { mark: <TodayMark>本日開催</TodayMark> },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('2026年12月16日').parentElement).toHaveTextContent(
      '2026年12月16日 本日開催',
    );
  },
};

/** The longest date, on a phone. */
export const TodayOnAPhone: Story = {
  args: {
    title: 'HOSHIMACHI SUISEI ARENA TOUR 2026「Once Upon a Stellar」',
    date: 'November 14, 2026 – February 27, 2027',
    startDate: '2026-11-14',
    artist: undefined,
    guests: [],
    mark: <TodayMark>Today</TodayMark>,
    labels: en.lives.detail.header,
  },
  globals: { viewport: { value: 'mobile1' } },
  play: async ({ canvasElement }) => {
    // On a line of its own, it starts where the date does.
    const mark = within(canvasElement).getByText('Today');
    const fact = mark.parentElement as HTMLElement;
    await expect(mark.getBoundingClientRect().left).toBeCloseTo(
      fact.getBoundingClientRect().left,
      0,
    );
    const root = canvasElement.ownerDocument.documentElement;
    await expect(root.scrollWidth).toBeLessThanOrEqual(root.clientWidth);
  },
};

/** Guests in the roster link to their pages. */
export const RosterGuests: Story = {
  args: {
    title: 'hololive English 1st Concert -Connect the World-',
    date: '2023年7月2日',
    startDate: '2023-07-02',
    venue: 'YouTube Theater（ロサンゼルス）',
    artist: undefined,
    guests: [
      person('sora', 'ときのそら'),
      person('hoshimachi-suisei', '星街すいせい'),
      person('marine', '宝鐘マリン'),
      person('ayunda-risu', 'アユンダ・リス'),
      person('moona-hoshinova', 'ムーナ・ホシノヴァ'),
      person('pavolia-reine', 'パヴォリア・レイネ'),
    ],
    siteUrl: 'https://connecttheworld.hololivepro.com/jp/',
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('link', { name: '星街すいせい' })).toHaveAttribute(
      'href',
      '/ja/talents/hoshimachi-suisei',
    );
  },
};

/** Nothing confirmed but the day: the venue says so, and there is no site. */
export const Unconfirmed: Story = {
  args: { venue: null, artist: undefined, guests: [], siteUrl: null },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('未確認')).toBeVisible();
    await expect(canvas.queryByRole('link')).toBeNull();
  },
};

/** The picture is above a long title on a phone. */
export const Phone: Story = {
  args: {
    title: '角巻わため 2nd Live「わためぇ Night Fever!! in TOKYO GARDEN THEATER」',
    date: '2024年1月31日',
    startDate: '2024-01-31',
    venue: '東京ガーデンシアター',
    artist: person('watame', '角巻わため'),
    guests: [],
    siteUrl: 'https://watame2ndlive.hololivepro.com/',
  },
  globals: { viewport: { value: 'mobile1' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const picture = canvas
      .getAllByTestId('talent-avatar')
      .map((one) => one.getBoundingClientRect())
      .find((box) => box.width > 0);
    const title = canvas.getByRole('heading', { level: 1 }).getBoundingClientRect();
    await expect(picture?.top).toBeLessThan(title.top);
    const root = canvasElement.ownerDocument.documentElement;
    await expect(root.scrollWidth).toBeLessThanOrEqual(root.clientWidth);
  },
};

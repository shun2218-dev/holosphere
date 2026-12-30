import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { TALENTS } from '@/data/hololive';
import { TALENT_PICTURES } from '@/data/talent-pictures';
import { talentPairPath } from '@/domain/talent/talent-url';
import { talentAffiliationLabel } from '@/i18n/affiliation-label';
import type { Locale } from '@/i18n/config';
import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';
import { localizedTalentName } from '@/i18n/talent-name';

import { type TalentCollab, TalentCollabs } from './TalentCollabs';

/** Someone in the roster, as the page builds them. */
const collab = (talentId: string, sessions: number, locale: Locale = 'ja'): TalentCollab => {
  const talent = TALENTS.find(({ id }) => id === talentId);
  if (!talent) throw new Error(`${talentId} isn't in the roster`);
  return {
    id: talent.id,
    name: localizedTalentName(talent, locale),
    generation: talentAffiliationLabel(talent, locale),
    color: talent.color,
    sessions,
    picture: TALENT_PICTURES.find((picture) => picture.talentId === talentId),
  };
};

/** 星街すいせい's eight, as in the design. */
const EIGHT: [string, number][] = [
  ['miko', 640],
  ['fubuki', 431],
  ['towa', 353],
  ['noel', 280],
  ['oozora-subaru', 259],
  ['omaru-polka', 241],
  ['watame', 229],
  ['nekomata-okayu', 221],
];

const meta = {
  title: 'Talent/TalentCollabs',
  component: TalentCollabs,
  parameters: { layout: 'fullscreen' },
  args: {
    talentId: 'hoshimachi-suisei',
    collabs: EIGHT.map(([id, count]) => collab(id, count)),
    headingId: 'collab-heading',
    labels: ja.talent.collabs,
    locale: 'ja' as const,
  },
  decorators: [
    (Story) => (
      <div className="p-5 md:p-10">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof TalentCollabs>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Eight tiles, 4 × 2. Each links to the streams the two were both in (#400). */
export const Populated: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const tiles = within(canvas.getByTestId('collab-tiles')).getAllByRole('link');
    await expect(tiles).toHaveLength(8);
    await expect(tiles[0]).toHaveAttribute(
      'href',
      talentPairPath('ja', 'hoshimachi-suisei', 'miko'),
    );
    await expect(tiles[0]).toHaveTextContent('さくらみこJP 0期生・640回2人が出た企画を見る');
    await expect(canvas.getByRole('heading', { level: 2 })).toHaveAccessibleName(
      'よく一緒に配信するタレント',
    );
  },
};

/** On a phone: the first five as a list, under the shorter heading. */
export const PopulatedOnAPhone: Story = {
  globals: { viewport: { value: 'mobile1' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('collab-tiles')).not.toBeVisible();
    const rows = within(canvas.getByTestId('collab-rows')).getAllByRole('link');
    await expect(rows).toHaveLength(5);
    await expect(rows[0]).toHaveTextContent('640回');
    await expect(rows[0]).toHaveAttribute('href', '/ja/talents/hoshimachi-suisei/with/miko');
    await expect(
      canvas.getByText('一緒に出た企画の回数。選ぶと、2人が出た企画の一覧へ。'),
    ).toBeVisible();
    // 44px or more to touch.
    await expect(rows[0].getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    // Only the shorter heading is read out.
    await expect(canvas.getByRole('heading', { level: 2 })).toHaveAccessibleName(
      'よく一緒に配信する相手',
    );
  },
};

/** One partner, and someone with no picture, who gets their colour instead. */
export const OneWithoutAPicture: Story = {
  args: {
    collabs: [{ ...collab('miko', 1), picture: undefined }],
  },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getAllByTestId('talent-avatar-colour').length,
    ).toBeGreaterThan(0);
    await expect(within(canvasElement).getByTestId('collaborator-miko')).toHaveTextContent(
      'JP 0期生・1回',
    );
  },
};

/** Someone in two groups (#654): both are named, and neither breaks inside. */
export const TwoGroupsOnAPhone: Story = {
  globals: { viewport: { value: 'mobile1' } },
  args: { collabs: [collab('fubuki', 1431), collab('mio', 353)] },
  play: async ({ canvasElement }) => {
    const rows = within(canvasElement).getByTestId('collab-rows');
    await expect(rows.scrollWidth).toBeLessThanOrEqual(rows.clientWidth);
    const [fubuki] = within(rows).getAllByRole('link');
    await expect(fubuki).toHaveTextContent('白上フブキJP 1期生・ゲーマーズ1,431回');
    for (const group of ['JP 1期生・', 'ゲーマーズ']) {
      await expect(within(fubuki).getByText(group).getClientRects()).toHaveLength(1);
    }
  },
};

export const TwoGroupsInEnglishOnAPhone: Story = {
  globals: { viewport: { value: 'mobile1' } },
  args: {
    collabs: [collab('fubuki', 1431, 'en'), collab('mio', 353, 'en')],
    labels: en.talent.collabs,
    locale: 'en' as const,
  },
  play: async ({ canvasElement }) => {
    const rows = within(canvasElement).getByTestId('collab-rows');
    await expect(rows.scrollWidth).toBeLessThanOrEqual(rows.clientWidth);
    await expect(within(rows).getAllByRole('link')[0]).toHaveTextContent('JP Gen 1 & Gamers');
  },
};

/** Long names and an unknown generation, on a phone: nothing leaves the page. */
export const LongNamesOnAPhone: Story = {
  globals: { viewport: { value: 'mobile1' } },
  args: {
    collabs: [
      collab('ouro-kronii', 12_345),
      {
        id: 'invented',
        name: 'とてもながいなまえのタレント・ブラッドフレイム・ローゼンタール',
        generation: null,
        color: '#4FB286',
        sessions: 3,
      },
    ],
  },
  play: async ({ canvasElement }) => {
    const rows = within(canvasElement).getByTestId('collab-rows');
    await expect(rows.scrollWidth).toBeLessThanOrEqual(rows.clientWidth);
    await expect(within(rows).getAllByRole('link')[0]).toHaveTextContent('12,345回');
  },
};

/** The same at desktop width, as tiles. */
export const LongNames: Story = {
  args: LongNamesOnAPhone.args,
  play: async ({ canvasElement }) => {
    const tiles = within(canvasElement).getByTestId('collab-tiles');
    await expect(tiles.scrollWidth).toBeLessThanOrEqual(tiles.clientWidth);
    await expect(within(tiles).getAllByRole('link')[1]).toHaveTextContent(
      /3回2人が出た企画を見る$/,
    );
  },
};

/** No one: one line, without the note on how collabs are counted. */
export const Empty: Story = {
  args: { collabs: [] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { level: 2 })).toHaveTextContent(
      'よく一緒に配信するタレント',
    );
    await expect(
      canvas.getByText('ほかのタレントと一緒に出た企画は、Shorts を除いてまだ確認できていません。'),
    ).toBeVisible();
  },
};

export const EmptyEnglish: Story = {
  args: { collabs: [], locale: 'en' as const, labels: en.talent.collabs },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { level: 2 })).toHaveTextContent(
      'Talents they stream with most',
    );
    await expect(
      canvas.getByText('No collabs with other talents found yet, apart from any Shorts.'),
    ).toBeVisible();
  },
};

export const English: Story = {
  args: {
    collabs: EIGHT.map(([id, count]) => collab(id, count, 'en')),
    labels: en.talent.collabs,
    locale: 'en' as const,
  },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTestId('collaborator-miko')).toHaveTextContent(
      'Sakura MikoJP Gen 0 · 640 collabsSee their videos',
    );
  },
};

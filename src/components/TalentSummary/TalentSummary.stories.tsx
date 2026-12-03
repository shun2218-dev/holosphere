import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { TalentTheme } from '@/components/TalentTheme/TalentTheme';
import { PageContainer } from '@/components/ui/PageContainer';
import { TALENTS } from '@/data/hololive';
import { TALENT_PICTURES } from '@/data/talent-pictures';
import { talentTheme } from '@/domain/talent/talent-theme';

import { type SummaryCollaborator, TalentStatRow, TalentSummary } from './TalentSummary';

const pictureOf = (id: string) => {
  const found = TALENT_PICTURES.find((picture) => picture.talentId === id);
  return found ? { videoId: found.videoId, crop: found.crop } : undefined;
};

const collaborator = (id: string, count: string): SummaryCollaborator => {
  const talent = TALENTS.find((entry) => entry.id === id);
  return {
    id,
    name: talent?.nameJp ?? talent?.name ?? id,
    color: talent?.color ?? '#ffffff',
    href: `/ja/talents/${id}`,
    picture: pictureOf(id),
    count,
  };
};

const suisei = TALENTS.find((talent) => talent.id === 'hoshimachi-suisei');

/** 星街すいせい's numbers on 2 December 2026, as in the design. */
const STATS = [
  { label: 'この90日の再生', value: '+4,977', unit: '万回' },
  { label: '自分のチャンネルの配信', value: '1,144', unit: '本' },
  { label: 'ほかの人の配信への出演', value: '2,244', unit: '回' },
  { label: '配信時間の合計', value: '1,324', unit: '時間' },
];

const meta = {
  title: 'Talent/TalentSummary',
  component: TalentSummary,
  parameters: { layout: 'fullscreen', nextjs: { appDirectory: true } },
  args: {
    name: '星街すいせい',
    color: suisei?.color ?? '#50E5F9',
    picture: pictureOf('hoshimachi-suisei'),
    stats: STATS,
    statsLabel: '主な数字',
    collaborators: [
      collaborator('miko', '640回'),
      collaborator('fubuki', '431回'),
      collaborator('towa', '353回'),
      collaborator('noel', '280回'),
      collaborator('oozora-subaru', '259回'),
    ],
    collaboratorsHeading: 'よく一緒に配信する',
    note: ['動画は2026年10月25日まで取り込み済み', '再生数は2026年12月2日に更新'],
    label: 'まとめ',
  },
  decorators: [
    (Story, { args, parameters }) => (
      <TalentTheme theme={talentTheme(args.color)}>
        <PageContainer gap="md">
          {/* The column's width on the page. */}
          <div className={parameters.fullWidth ? undefined : 'w-[240px] max-w-full'}>
            <Story />
          </div>
        </PageContainer>
      </TalentTheme>
    ),
  ],
} satisfies Meta<typeof TalentSummary>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Avatar, four numbers, five collaborators with their pictures, and the data note. */
export const Populated: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const aside = canvas.getByRole('complementary', { name: 'まとめ' });
    await expect(within(aside).getAllByRole('term')).toHaveLength(4);
    await expect(within(aside).getAllByRole('definition')[0]).toHaveTextContent('+4,977万回');
    await expect(canvas.getByTestId('summary-collaborator-miko')).toHaveAttribute(
      'href',
      '/ja/talents/miko',
    );
    for (const link of within(aside).getAllByRole('link')) {
      await expect(link.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    }
    await expect(canvas.getByTestId('talent-data-note')).toHaveTextContent(
      '動画は2026年10月25日まで取り込み済み再生数は2026年12月2日に更新',
    );
  },
};

/** No growth data yet and nobody streamed with: a dash, and no empty list. */
export const NoCollaborators: Story = {
  args: {
    stats: [{ label: 'この90日の再生', value: '—', unit: '' }, ...STATS.slice(1)],
    collaborators: [],
    note: ['動画は2026年10月25日まで取り込み済み'],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByText('よく一緒に配信する')).toBeNull();
    await expect(canvas.getAllByRole('definition')[0]).toHaveTextContent(/^—$/);
  },
};

/** Long names in a 240px column, and a talent without a picture: they wrap, never overflow. */
export const LongNames: Story = {
  args: {
    name: 'エリザベス・ローズ・ブラッドフレイム',
    color: '#C63639',
    picture: undefined,
    collaborators: [
      collaborator('nerissa-ravencroft', '58回'),
      collaborator('cecilia-immergreen', '41回'),
      { ...collaborator('raora-panthera', '1,203回'), picture: undefined },
    ],
  },
  play: async ({ canvasElement }) => {
    const aside = within(canvasElement).getByTestId('talent-summary');
    await expect(aside.scrollWidth).toBeLessThanOrEqual(aside.clientWidth);
    await expect(within(aside).getAllByTestId('talent-avatar-colour').length).toBeGreaterThan(0);
  },
};

/** Nothing known at all: the name and the numbers, with no note. */
export const Empty: Story = {
  args: {
    stats: [
      { label: 'この90日の再生', value: '—', unit: '' },
      { label: '自分のチャンネルの配信', value: '0', unit: '本' },
      { label: 'ほかの人の配信への出演', value: '0', unit: '回' },
      { label: '配信時間の合計', value: '0', unit: '時間' },
    ],
    collaborators: [],
    note: [],
  },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByTestId('talent-data-note')).toBeNull();
  },
};

/** The phone version: three numbers in a row, under the hero. */
export const RowOnAPhone: Story = {
  globals: { viewport: { value: 'mobile1' } },
  parameters: { fullWidth: true },
  render: () => (
    <TalentStatRow
      label="主な数字"
      stats={[
        { label: '90日の再生', value: '+4,977', unit: '万' },
        { label: '自分の配信', value: '1,144', unit: '本' },
        { label: 'ほかへの出演', value: '2,244', unit: '回' },
      ]}
    />
  ),
  play: async ({ canvasElement }) => {
    const row = within(canvasElement).getByTestId('talent-stat-row');
    await expect(row.scrollWidth).toBeLessThanOrEqual(row.clientWidth);
    const tops = new Set(
      within(row)
        .getAllByRole('definition')
        .map((number) => Math.round(number.getBoundingClientRect().top)),
    );
    await expect(tops.size).toBe(1);
  },
};

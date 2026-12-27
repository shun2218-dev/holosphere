import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { TalentTheme } from '@/components/TalentTheme/TalentTheme';
import { TalentUnitMates } from '@/components/TalentUnitMates/TalentUnitMates';
import { PageContainer } from '@/components/ui/PageContainer';
import { TALENTS } from '@/data/hololive';
import { TALENT_PICTURES } from '@/data/talent-pictures';
import { talentTheme } from '@/domain/talent/talent-theme';
import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';
import { sharedChannelNote } from '@/i18n/talent-name';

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

const AIRTIME_NOTE = ja.talent.frame.stats.airtimeNote;

/** 星街すいせい's numbers on 2 December 2026, as in the design. */
const STATS = [
  { label: '90日間の再生', value: '+4,977', unit: '万回' },
  { label: '自分のチャンネルの配信・動画', value: '1,144', unit: '本' },
  { label: 'ほかの人の配信・動画への出演', value: '2,244', unit: '本' },
  { label: '配信時間の合計', value: '1,324', unit: '時間', note: AIRTIME_NOTE },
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
    collaboratorsHeading: 'よく一緒に配信する相手',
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

/** No growth data yet and nobody streamed with: 集計中 (#427), and no empty list. */
export const NoCollaborators: Story = {
  args: {
    stats: [{ label: '90日間の再生', value: '集計中', unit: '' }, ...STATS.slice(1)],
    collaborators: [],
    note: ['動画は2026年10月25日まで取り込み済み'],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByText('よく一緒に配信する相手')).toBeNull();
    await expect(canvas.getAllByRole('definition')[0]).toHaveTextContent(/^集計中$/);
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
      { label: '90日間の再生', value: '集計中', unit: '' },
      { label: '自分のチャンネルの配信・動画', value: '0', unit: '本' },
      { label: 'ほかの人の配信・動画への出演', value: '0', unit: '本' },
      { label: '配信時間の合計', value: '0', unit: '時間', note: AIRTIME_NOTE },
    ],
    collaborators: [],
    note: [],
  },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByTestId('talent-data-note')).toBeNull();
  },
};

const mate = (id: string) => {
  const talent = TALENTS.find((entry) => entry.id === id);
  return {
    id,
    name: talent?.nameJp ?? id,
    color: talent?.color ?? '#ffffff',
    href: `/ja/talents/${id}`,
    picture: pictureOf(id),
    debut: `${talent?.debutDate.replace(/^(\d+)-0?(\d+)-0?(\d+)$/, '$1年$2月$3日')}デビュー`,
    debutShort: `${talent?.debutDate.replace(/^\d+-0?(\d+)-0?(\d+)$/, '$1月$2日')}デビュー`,
  };
};

const mela = TALENTS.find((talent) => talent.id === 'achichi-mela');

/**
 * A new talent (#427): 集計中 and why, under the numbers, and the others in her unit
 * after who she streams with. Her numbers on 4 December 2026.
 */
export const NewTalent: Story = {
  args: {
    name: '熱千めら',
    color: mela?.color ?? '#53B0FF',
    picture: pictureOf('achichi-mela'),
    stats: [
      { label: '90日間の再生', value: '集計中', unit: '' },
      { label: '自分のチャンネルの配信・動画', value: '15', unit: '本' },
      { label: 'ほかの人の配信・動画への出演', value: '9', unit: '本' },
      { label: '配信時間の合計', value: '21', unit: '時間', note: AIRTIME_NOTE },
    ],
    statsNote:
      'いま見られる再生数は2026年12月4日の分だけです。2日分の再生数がそろうと、増えた数を出します。',
    collaborators: [collaborator('hyakuto-kyoko', '11回'), collaborator('suzuna-tsuzuri', '6回')],
    note: ['動画は2026年12月4日まで取り込み済み', '再生数は2026年12月4日に更新'],
    children: (
      <TalentUnitMates
        heading="JP アソビ★まわり隊！のほかの3人"
        mates={['sorashina-sopia', 'suzuna-tsuzuri', 'hyakuto-kyoko'].map(mate)}
        all={{
          label: 'JP アソビ★まわり隊！の4人を一覧で見る',
          group: 'JP アソビ★まわり隊！',
          href: '/ja/talents?group=asobimawaritai',
        }}
        layout="list"
        headingId="unit-mates-list"
      />
    ),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByRole('definition')[0]).toHaveTextContent(/^集計中$/);
    await expect(canvas.getByTestId('talent-stats-note')).toHaveTextContent(
      'いま見られる再生数は2026年12月4日の分だけです。',
    );
    const aside = canvas.getByTestId('talent-summary');
    await expect(within(aside).getByTestId('talent-unit-mates-list')).toBeVisible();
    await expect(aside.scrollWidth).toBeLessThanOrEqual(aside.clientWidth);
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
        { label: '自分の配信・動画', value: '1,144', unit: '本' },
        { label: 'ほかへの出演', value: '2,244', unit: '本' },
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

/** A new talent on a phone (#427): 集計中, and why under the row. */
export const RowWithNoteOnAPhone: Story = {
  globals: { viewport: { value: 'mobile1' } },
  parameters: { fullWidth: true },
  render: () => (
    <TalentStatRow
      label="主な数字"
      stats={[
        { label: '90日の再生', value: '集計中', unit: '' },
        { label: '自分の配信・動画', value: '15', unit: '本' },
        { label: 'ほかへの出演', value: '9', unit: '本' },
      ]}
      note="いま見られる再生数は2026年12月4日の分だけです。2日分の再生数がそろうと、増えた数を出します。"
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const row = canvas.getByTestId('talent-stat-row');
    await expect(row.scrollWidth).toBeLessThanOrEqual(row.clientWidth);
    await expect(canvas.getByTestId('talent-stat-row-note')).toBeVisible();
  },
};

const NOTE_JA = sharedChannelNote(ja.talent.frame.sharedChannel, TALENTS, 'ja');
const NOTE_EN = sharedChannelNote(en.talent.frame.sharedChannel, TALENTS, 'en');

/** Mococo's numbers include the videos of both on the shared channel (#532): the note says so. */
export const SharedChannel: Story = {
  args: {
    name: 'モココ・アビスガード',
    color: '#F7A6CA',
    picture: pictureOf('mococo-abyssgard'),
    stats: [
      { label: '90日間の再生', value: '+898', unit: '万回' },
      { label: '自分のチャンネルの配信・動画', value: '980', unit: '本' },
      { label: 'ほかの人の配信・動画への出演', value: '430', unit: '本' },
      { label: '配信時間の合計', value: '2,240', unit: '時間', note: AIRTIME_NOTE },
    ],
    channelNote: NOTE_JA,
    collaborators: [
      // Not Fuwawa: they share the channel (#541).
      collaborator('koseki-bijou', '182回'),
      collaborator('nerissa-ravencroft', '166回'),
    ],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('talent-channel-note')).toHaveTextContent(
      'フワワ・アビスガードとモココ・アビスガードは、同じYouTubeチャンネルを使っています。動画と数字は、両方のページに表示されます。ソロと確認できた動画は、そのタレントのページだけに表示されます。',
    );
    const aside = canvas.getByTestId('talent-summary');
    await expect(aside.scrollWidth).toBeLessThanOrEqual(aside.clientWidth);
  },
};

/** The same in English, before two days of views: the reason for that comes first. */
export const SharedChannelEnglish: Story = {
  args: {
    ...SharedChannel.args,
    name: 'Mococo Abyssgard',
    stats: [
      { label: 'Views in 90 days', value: 'Counting', unit: '' },
      { label: 'Streams on their channel', value: '980', unit: '' },
    ],
    statsNote: en.talent.frame.viewsPendingNone,
    channelNote: NOTE_EN,
    collaborators: [],
    note: [],
  },
};

const rowOnAPhone = (lang: 'ja' | 'en') => (
  <TalentStatRow
    label="numbers"
    stats={[
      {
        label: lang === 'ja' ? '90日の再生' : '90-day views',
        value: '+898',
        unit: lang === 'ja' ? '万' : 'K',
      },
      { label: lang === 'ja' ? '自分の配信・動画' : 'Own streams', value: '980', unit: '' },
      { label: lang === 'ja' ? 'ほかへの出演' : 'Guest spots', value: '430', unit: '' },
    ]}
    channelNote={lang === 'ja' ? NOTE_JA : NOTE_EN}
  />
);

/** The note on a phone, under the row (#532). */
export const RowSharedChannel: Story = {
  globals: { viewport: { value: 'mobile1' } },
  parameters: { fullWidth: true },
  render: () => rowOnAPhone('ja'),
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTestId('talent-stat-row-channel-note')).toBeVisible();
  },
};

export const RowSharedChannelEnglish: Story = {
  ...RowSharedChannel,
  render: () => rowOnAPhone('en'),
};

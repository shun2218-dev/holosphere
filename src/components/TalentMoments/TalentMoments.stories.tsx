import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import { TalentTheme } from '@/components/TalentTheme/TalentTheme';
import { PageContainer } from '@/components/ui/PageContainer';
import { TALENTS } from '@/data/hololive';
import { buildTalentMoments } from '@/domain/talent/moments';
import { talentTheme } from '@/domain/talent/talent-theme';
import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';

import { SUISEI_MOMENTS } from './fixtures';
import { TalentMoments } from './TalentMoments';

/** As on the talent page: 星街すいせい's colours. */
const suisei = talentTheme(TALENTS.find((t) => t.nameJp === '星街すいせい')?.color ?? '');

const meta = {
  title: 'Talent/TalentMoments',
  component: TalentMoments,
  parameters: { layout: 'fullscreen', nextjs: { appDirectory: true } },
  args: {
    moments: SUISEI_MOMENTS,
    labels: ja.talentMoments,
    locale: 'ja' as const,
    talentName: '星街すいせい',
  },
  decorators: [
    (Story) => (
      <TalentTheme theme={suisei}>
        <div className="min-h-screen">
          <PageContainer gap="md">
            <Story />
          </PageContainer>
        </div>
      </TalentTheme>
    ),
  ],
} satisfies Meta<typeof TalentMoments>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Populated: eight moments, the first six shown, then 「すべて見る（8件）」. */
export const Populated: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByRole('listitem')).toHaveLength(6);
    const showAll = canvas.getByTestId('moments-show-all');
    await expect(showAll).toHaveTextContent('すべて見る（8件）');
    await userEvent.click(showAll);
    await expect(canvas.getAllByRole('listitem')).toHaveLength(8);
    await expect(canvas.getByTestId('moment-spike:stellar').querySelector('a')).toHaveFocus();
  },
};

/** On the narrowest phone: the number moves under the title; no sideways scroll. */
export const PopulatedOnAPhone: Story = {
  globals: { viewport: { value: 'mobile1' } },
  play: async ({ canvasElement }) => {
    const section = within(canvasElement).getByTestId('talent-moments');
    await expect(section.scrollWidth).toBeLessThanOrEqual(section.clientWidth);
  },
};

/** The same rows in English. */
export const English: Story = {
  args: {
    labels: en.talentMoments,
    locale: 'en',
    // The numbers as `buildTalentMoments` writes them with the English labels.
    moments: SUISEI_MOMENTS.map((m) => {
      const spike = /^1日([\d,]+)コメント$/.exec(m.value);
      const usual = /（ふだんは(\d+)以下）/.exec(m.note);
      if (spike) {
        return {
          ...m,
          value: `${spike[1]} comments a day`,
          note: usual ? `(usually ${usual[1]} or fewer)` : '',
        };
      }
      const records: Record<string, [string, string]> = {
        'record:most_viewed_stream': ['190M views', '(the most viewed)'],
        'record:nth_game_stream': ['Minecraft stream no. 100', ''],
        'record:engagement': ['13.37% likes and comments per view', '(the highest)'],
      };
      const [value, note] = records[m.key] ?? [m.value, m.note];
      return { ...m, value, note };
    }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { level: 2 })).toHaveTextContent('Big moments');
    await expect(canvas.getByRole('button', { name: 'MVs & songs' })).toBeInTheDocument();
  },
};

/** 129,999 comments a day on a video that usually gets 12,345, as the page builds the row. */
const largeSpike = (dict: typeof ja, locale: 'ja' | 'en') =>
  buildTalentMoments(
    {
      chapters: [
        {
          videoId: 'large',
          title: 'ビビデバ / 星街すいせい(official)',
          startedAt: '2026-10-14T15:30:00.000Z',
          endedAt: '2026-10-15T15:30:00.000Z',
          commentsPerDay: 129_999,
          baselineCommentsPerDay: 12_345,
          spikeRatio: 10.5,
        },
      ],
      milestones: [],
      topVideo: null,
      videos: [],
    },
    dict.talentMoments,
    locale,
  );

/** The spike is cut off; 「ふだんは1.3万以下」 is rounded up, or it would be untrue (#546). */
export const LargeCounts: Story = {
  args: { moments: largeSpike(ja, 'ja') },
  play: async ({ canvasElement }) => {
    const row = within(canvasElement).getByTestId('moment-spike:large');
    await expect(row).toHaveTextContent('1日12.9万コメント');
    await expect(row).toHaveTextContent('（ふだんは1.3万以下）');
  },
};

export const LargeCountsEnglish: Story = {
  args: { moments: largeSpike(en, 'en'), labels: en.talentMoments, locale: 'en' },
  play: async ({ canvasElement }) => {
    const row = within(canvasElement).getByTestId('moment-spike:large');
    await expect(row).toHaveTextContent('129K comments a day');
    await expect(row).toHaveTextContent('(usually 12.4K or fewer)');
  },
};

/** Empty: one line, no chips. */
export const Empty: Story = {
  args: { moments: [] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('talent-moments-empty')).toHaveTextContent(
      ja.talentMoments.empty,
    );
    await expect(canvas.queryByRole('group')).toBeNull();
  },
};

/** One moment: no 「すべて見る」. */
export const OneItem: Story = {
  args: { moments: SUISEI_MOMENTS.slice(0, 1) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByRole('listitem')).toHaveLength(1);
    await expect(canvas.queryByTestId('moments-show-all')).toBeNull();
  },
};

const LONG =
  '【歌枠リレー】みんなで歌う！ホロライブ夏祭りスペシャル2026〜朝まで止まらないメドレー耐久〜 #ホロ夏祭り #星街すいせい #歌枠';

/** Long titles and a long unbroken word wrap inside the row, on a phone too. */
export const LongTitles: Story = {
  globals: { viewport: { value: 'mobile1' } },
  args: {
    moments: [
      { ...SUISEI_MOMENTS[0], title: LONG },
      {
        ...SUISEI_MOMENTS[1],
        title: 'Supercalifragilisticexpialidocious_Stellar_Stellar_Official_Music_Video_2026',
      },
      { ...SUISEI_MOMENTS[4], value: '12,345,678,901回' },
    ],
  },
  play: async ({ canvasElement }) => {
    const section = within(canvasElement).getByTestId('talent-moments');
    await expect(section.scrollWidth).toBeLessThanOrEqual(section.clientWidth);
  },
};

const emptyFilterPlay =
  (name: string): Story['play'] =>
  async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name }));
    await expect(canvas.getByRole('button', { name })).toHaveAttribute('aria-pressed', 'true');
    await expect(canvas.getByTestId('moments-filter-empty')).toHaveTextContent(
      `「${name}」は、まだありません。`,
    );
  };

/** MV・歌 with nothing: only streams and records. */
export const NoMusic: Story = {
  args: { moments: SUISEI_MOMENTS.filter((m) => m.kind !== 'music') },
  play: emptyFilterPlay('MV・歌'),
};

/** 配信 with nothing: only songs and records. */
export const NoStreams: Story = {
  args: { moments: SUISEI_MOMENTS.filter((m) => m.kind !== 'stream') },
  play: emptyFilterPlay('配信'),
};

/** 記録 with nothing: only comment spikes. */
export const NoRecords: Story = {
  args: { moments: SUISEI_MOMENTS.filter((m) => m.kind !== 'record') },
  play: emptyFilterPlay('記録'),
};

/**
 * A comment spike on a video we have no row for (#395): its kind is unknown, so the row
 * shows its date only, appears under すべて, and is in neither MV・歌 nor 配信.
 */
export const SpikeWithoutVideoRow: Story = {
  args: {
    moments: [
      {
        ...SUISEI_MOMENTS[0],
        key: 'spike:dzeal',
        kind: null,
        title: 'D/Zeal「餞の鳥」/ ときのそら × 星街すいせい(Cover)',
        videoId: 'dzeal',
      },
      SUISEI_MOMENTS[2],
    ],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const row = canvas.getByTestId('moment-spike:dzeal');
    await expect(row).toHaveTextContent('2026年10月15日D/Zeal');
    await expect(row).not.toHaveTextContent('・');
    await expect(row).not.toHaveTextContent('配信');
    await userEvent.click(canvas.getByRole('button', { name: '配信' }));
    await expect(canvas.queryByTestId('moment-spike:dzeal')).toBeNull();
    await expect(canvas.getByTestId('moment-spike:zatsudan')).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'MV・歌' }));
    await expect(canvas.getByTestId('moments-filter-empty')).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'すべて' }));
    await expect(canvas.getByTestId('moment-spike:dzeal')).toBeVisible();
  },
};

/** A row whose record names no video and has no date: a blank picture and —. */
export const RecordWithoutVideo: Story = {
  args: {
    moments: [{ ...SUISEI_MOMENTS[4], videoId: null, date: null, title: 'いちばん見られた動画' }],
  },
  play: async ({ canvasElement }) => {
    const row = within(canvasElement).getByTestId('moment-record:most_viewed_stream');
    await expect(row).toHaveTextContent('—・記録');
    await expect(row.querySelector('a')).toBeNull();
  },
};

/**
 * Records only. Each milestone has a share button; the engagement record has none, as
 * it has no share card of its own. With no share sheet, the link is copied and one
 * line says so.
 */
export const ShareARecord: Story = {
  args: { moments: SUISEI_MOMENTS.filter((m) => m.kind === 'record') },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const copied: string[] = [];
    const share = Object.getOwnPropertyDescriptor(navigator, 'share');
    const clipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async (text: string) => void copied.push(text) },
      configurable: true,
    });
    await expect(canvas.queryByTestId('moment-share-record:engagement')).toBeNull();
    try {
      const button = canvas.getByRole('button', {
        name: '「ビビデバ / 星街すいせい(official)」の記録を共有',
      });
      await expect(button.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
      await userEvent.click(button);
      const status = canvas.getByTestId('moment-share-status-record:most_viewed_stream');
      await waitFor(() => expect(status).toHaveTextContent('リンクをコピーしました。'));
      await expect(new URL(copied[0]).searchParams.get('m')).toBe('most_viewed_stream');
    } finally {
      if (share) Object.defineProperty(navigator, 'share', share);
      else Reflect.deleteProperty(navigator, 'share');
      if (clipboard) Object.defineProperty(navigator, 'clipboard', clipboard);
      else Reflect.deleteProperty(navigator, 'clipboard');
    }
  },
};

/** Stands in for the browser's share sheet (none) and a clipboard that refuses. */
const refuseClipboard = () => {
  const real = (['share', 'clipboard'] as const).map(
    (name) => [name, Object.getOwnPropertyDescriptor(navigator, name)] as const,
  );
  Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
  Object.defineProperty(navigator, 'clipboard', {
    value: { writeText: async () => Promise.reject(new Error('denied')) },
    configurable: true,
  });
  return () => {
    for (const [name, descriptor] of real) {
      if (descriptor) Object.defineProperty(navigator, name, descriptor);
      else Reflect.deleteProperty(navigator, name);
    }
  };
};

/**
 * The link couldn't be copied (#528): a small band under the row, unlike the quiet line
 * when it was. Focus stays on the share button.
 */
export const ShareFailed: Story = {
  args: { moments: SUISEI_MOMENTS.filter((m) => m.kind === 'record') },
  beforeEach: refuseClipboard,
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const button = canvas.getByTestId('moment-share-record:most_viewed_stream');
    await userEvent.click(button);
    const status = canvas.getByTestId('moment-share-status-record:most_viewed_stream');
    await waitFor(() => expect(status).toHaveTextContent(args.labels.copyFailed));
    await expect(within(status).getByTestId('icon-warning')).toBeVisible();
    await expect(button).toHaveFocus();
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};

export const ShareFailedOnAPhone: Story = {
  ...ShareFailed,
  globals: { viewport: { value: 'mobile1' } },
};

export const ShareFailedInEnglishOnAPhone: Story = {
  ...ShareFailedOnAPhone,
  args: { ...ShareFailed.args, labels: en.talentMoments, locale: 'en' },
};

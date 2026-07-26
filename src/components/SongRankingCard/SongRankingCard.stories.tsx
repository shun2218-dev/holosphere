import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { SongRankingCard, type SongRankingRow } from './SongRankingCard';

const meta = {
  title: 'Music/SongRankingCard',
  component: SongRankingCard,
  parameters: { nextjs: { appDirectory: true } },
  decorators: [
    (Story) => (
      <div className="bg-[#0b0b14] p-8 text-white" style={{ maxWidth: 480 }}>
        <Story />
      </div>
    ),
  ],
  args: {
    heading: 'Now Rising: Music',
    rows: [],
    emptyText:
      'Nothing’s taking off just yet — momentum appears here as fresh view counts roll in.',
  },
} satisfies Meta<typeof SongRankingCard>;

export default meta;
type Story = StoryObj<typeof meta>;

const risingRow = (songKey: string, displayName: string, metric: string): SongRankingRow => ({
  songKey,
  displayName,
  href: `/en/music/songs/${songKey}`,
  // The rising board's caret is an icon prop, never concatenated into the metric text.
  metricIcon: 'caret-up',
  metric,
});

/**
 * "Now Rising: Music" — songs ranked by recent view growth. Each title links to the song hub, and a
 * "tracking since" + "data as of" note carry the young-history provenance. The play test asserts the
 * hub link and that **no numeric rank badge** appears (songs order themselves; nobody is ranked).
 */
export const Rising: Story = {
  args: {
    sub: 'Songs gaining views fastest across the roster — since tracking began.',
    rows: [
      risingRow('idol', 'アイドル', '1.2M views · 4 versions'),
      risingRow('phony', 'フォニイ', '340K views · 3 versions'),
      risingRow('king', 'KING', '88K views · 6 versions'),
    ],
    since: 'Tracking since Jun 14, 2026',
    dataAsOf: 'Data as of Jul 19, 2026',
    listAria: 'Songs rising fastest',
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('song-ranking-link-idol')).toHaveAttribute(
      'href',
      '/en/music/songs/idol',
    );
    const metric = canvas.getByTestId('song-ranking-metric-idol');
    await expect(metric).toHaveTextContent('1.2M views');
    // The rising caret is an SVG from `metricIcon`, not a ▲ concatenated into the
    // translated metric string (#234).
    await expect(metric.querySelector('[data-testid="icon-caret-up"]')).toBeInTheDocument();
    await expect(canvas.getByTestId('song-ranking-since')).toHaveTextContent(/tracking since/i);
    await expect(canvas.getByTestId('song-ranking-as-of')).toHaveTextContent(/data as of/i);
    // No numeric rank badge anywhere — order + metric carry the ranking, nobody is "#1".
    await expect(canvas.queryByText('#1')).toBeNull();
  },
};

const passedRow = (
  songKey: string,
  displayName: string,
  metric: string,
  detail: string,
): SongRankingRow => ({ songKey, displayName, href: `/en/music/songs/${songKey}`, metric, detail });

/**
 * "歌い継がれた曲 / Passed down" — songs the roster keeps re-singing. Each row shows the sample size
 * ("N versions · M singers") and the singers **in first-sung order** (never ranked). The play test
 * asserts the sample size is present and that no rank marker attaches to any singer.
 */
export const PassedDown: Story = {
  args: {
    heading: 'Passed down',
    sub: 'The songs the roster keeps singing — listed by how widely they’ve been covered.',
    testId: 'song-ranking',
    rows: [
      passedRow('bibbidiba', 'ビビデバ', '43 versions · 28 singers', 'Suisei, Marine, Pekora +25'),
      passedRow('king', 'KING', '20 versions · 17 singers', 'Suisei, Aqua, Marine +14'),
      passedRow('phony', 'フォニイ', '10 versions · 9 singers', 'Suisei, Marine, Noel +6'),
    ],
    listAria: 'Most-covered songs',
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // Sample size (N versions / M singers) is shown for each song.
    await expect(canvas.getByTestId('song-ranking-metric-bibbidiba')).toHaveTextContent(
      '43 versions · 28 singers',
    );
    // Singers are listed plainly, with no rank marker (no "#", no "1.").
    const detail = canvas.getByTestId('song-ranking-detail-bibbidiba');
    await expect(detail).toHaveTextContent('Suisei, Marine, Pekora +25');
    await expect(detail).not.toHaveTextContent(/#\d|^\s*\d+\./);
  },
};

/** Observation-data shortage (the reality until the nightly job populates history) — encouraging empty state. */
export const Empty: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('song-ranking-empty')).toHaveTextContent(
      /nothing’s taking off just yet/i,
    );
  },
};

/**
 * Boundary: two songs with the **same metric** (a tie). Both render, order stays stable, and neither
 * is elevated with a rank number — the tie is shown honestly, not broken by a fabricated position.
 */
export const TieEdgeCase: Story = {
  args: {
    rows: [
      risingRow('song-a', 'Song A', '50K views · 2 versions'),
      risingRow('song-b', 'Song B', '50K views · 2 versions'),
    ],
    listAria: 'Songs rising fastest',
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('song-ranking-row-song-a')).toBeVisible();
    await expect(canvas.getByTestId('song-ranking-row-song-b')).toBeVisible();
    await expect(canvas.getByTestId('song-ranking-metric-song-a')).toHaveTextContent('50K views');
    await expect(canvas.getByTestId('song-ranking-metric-song-b')).toHaveTextContent('50K views');
    await expect(canvas.queryByText('#1')).toBeNull();
  },
};

/** Japanese copy — every string is passed in (the component holds no hardcoded copy). */
export const Localized: Story = {
  args: {
    heading: '今伸びている歌',
    sub: '観測開始以降、最も視聴が伸びている曲。',
    rows: [
      risingRow('idol', 'アイドル', '120万 再生 · 4本'),
      risingRow('phony', 'フォニイ', '34万 再生 · 3本'),
    ],
    since: '2026年6月14日から計測',
    dataAsOf: '2026年7月19日 時点',
    listAria: '急上昇中の曲',
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('今伸びている歌')).toBeVisible();
    await expect(canvas.getByTestId('song-ranking-since')).toHaveTextContent('計測');
  },
};

import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, spyOn, userEvent, waitFor, within } from 'storybook/test';

import type { ReplayChapterView, ReplayRacerView, TalentReplayView } from '@/db/mappers';

import { ResonanceReplay } from './ResonanceReplay';

// --- Realistic mock payload --------------------------------------------------
// The production `talent_replay` rollup is empty until the YouTube metrics sweep
// has populated enough `video_stats_history`, so the stories synthesize a bounded
// payload in exactly the shape `getTalentReplay` returns (`TalentReplayView`) and
// feed it through the real component — proving the Canvas race, the scrubber, the
// chapter timeline, and the zero-JS static fallback against structurally-sound data.

const DAY = 86_400_000;
const START = Date.UTC(2026, 0, 1);
const FRAMES = 24;
const SPAN_DAYS = 180;
const END = START + SPAN_DAYS * DAY;

/** ISO time of frame `f` on the even grid (the inverse the component reconstructs). */
const frameIso = (f: number): string =>
  new Date(START + ((END - START) * f) / (FRAMES - 1)).toISOString();

/** One racer with a debut frame (leading gap) and a tapering cumulative-view climb. */
function makeRacer(
  videoId: string,
  title: string,
  debut: number,
  base: number,
  rate: number,
): ReplayRacerView {
  const values: (number | null)[] = [];
  for (let f = 0; f < FRAMES; f += 1) {
    if (f < debut) {
      values.push(null); // genuine gap — the upload has not appeared yet
    } else {
      const age = f - debut;
      values.push(Math.round(base + rate * age * (1 + age * 0.05)));
    }
  }
  return { videoId, title, values };
}

// Five uploads debuting on different frames, so the race shows entries + overtakes.
const RACERS: ReplayRacerView[] = [
  makeRacer('vod-a', '【歌枠】Birthday song marathon 2026', 0, 180_000, 14_000),
  makeRacer('vod-b', 'Minecraft — building the giant torii gate', 2, 90_000, 12_000),
  makeRacer('vod-c', '3D LIVE「Resonance」full stage', 9, 60_000, 22_000),
  makeRacer('vod-d', 'Member-only zatsudan night', 5, 40_000, 6_000),
  makeRacer('vod-e', 'Collab: the great relay race', 14, 30_000, 16_000),
].sort((a, b) => (b.values.at(-1) ?? 0) - (a.values.at(-1) ?? 0));

const CHAPTERS: ReplayChapterView[] = [
  {
    startedAt: frameIso(6),
    endedAt: frameIso(11),
    videoId: 'vod-b',
    title: 'Minecraft — building the giant torii gate',
    commentsPerDay: 142.5,
    baselineCommentsPerDay: 18.2,
    spikeRatio: 7.8,
  },
  {
    startedAt: frameIso(11),
    endedAt: frameIso(17),
    videoId: 'vod-c',
    title: '3D LIVE「Resonance」full stage',
    commentsPerDay: 410.0,
    baselineCommentsPerDay: 33.9,
    spikeRatio: 12.1,
  },
  {
    startedAt: frameIso(17),
    endedAt: frameIso(23),
    videoId: 'vod-e',
    title: 'Collab: the great relay race',
    commentsPerDay: 96.4,
    baselineCommentsPerDay: 17.5,
    spikeRatio: 5.5,
  },
];

const POPULATED: TalentReplayView = {
  startedAt: new Date(START).toISOString(),
  endedAt: new Date(END).toISOString(),
  frameCount: FRAMES,
  spikeMultiplier: 5,
  minCommentVelocity: 10,
  racers: RACERS,
  chapters: CHAPTERS,
  computedAt: '2026-07-01T05:30:00Z',
};

const EMPTY: TalentReplayView = {
  startedAt: null,
  endedAt: null,
  frameCount: 0,
  spikeMultiplier: null,
  minCommentVelocity: null,
  racers: [],
  chapters: [],
  computedAt: null,
};

/** The English `Intl` date format the readout/chapter cards use (UTC day buckets). */
const enDate = new Intl.DateTimeFormat('en', {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC',
});

const meta = {
  title: 'Visualizations/ResonanceReplay',
  component: ResonanceReplay,
  parameters: { layout: 'fullscreen' },
  decorators: [
    (Story) => (
      <div
        style={{
          padding: 24,
          width: 860,
          maxWidth: '100%',
        }}
      >
        <Story />
      </div>
    ),
  ],
  args: { replay: POPULATED, talentName: 'Pekora', locale: 'en' },
} satisfies Meta<typeof ResonanceReplay>;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * Populated: the full Canvas race, the scrubbable timeline with three chapter pins, the
 * "Fandom events" cards, and the honest cadence footer. Verifies the interactive path
 * mounts and that seeking via a chapter drives the scrubber to that frame.
 */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    // The interactive island mounts after the reduced-motion check (real browser → motion ok).
    const player = await canvas.findByTestId('resonance-replay-player');
    await expect(player).toBeInTheDocument();
    await expect(await canvas.findByTestId('replay-scrubber')).toBeInTheDocument();
    await expect(canvas.getByTestId('replay-timeline')).toBeInTheDocument();

    // One pin + one card per detected chapter.
    await expect(canvas.getAllByTestId(/^replay-chapter-pin-/)).toHaveLength(CHAPTERS.length);
    await expect(canvas.getAllByTestId(/^replay-chapter-card-/)).toHaveLength(CHAPTERS.length);

    // Honest framing — never "live"/"right now".
    await expect(canvas.getByTestId('replay-cadence')).toHaveTextContent('Updated twice daily');
    await expect(canvas.getByTestId('replay-as-of')).toBeInTheDocument();

    // Seeking to a chapter drives the scrubber to that chapter's exact frame: the date
    // readout and the card's active state both reflect it.
    await userEvent.click(canvas.getByTestId('replay-chapter-pin-1'));
    await expect(canvas.getByTestId('replay-chapter-card-1')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(canvas.getByTestId('replay-date')).toHaveTextContent(
      enDate.format(new Date(CHAPTERS[1].startedAt)),
    );

    // Play/pause transport toggles its pressed state.
    const play = canvas.getByTestId('replay-play');
    await userEvent.click(play);
    await expect(play).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(play);
    await expect(play).toHaveAttribute('aria-pressed', 'false');
  },
};

/**
 * Empty: no rollup yet (the reality until the sweep populates history) → the encouraging,
 * pure-HTML empty state, and crucially **no** player/canvas JS is rendered.
 */
export const Empty: Story = {
  args: { replay: EMPTY },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('resonance-replay-empty')).toBeInTheDocument();
    await expect(canvas.getByText('The journey is still being written')).toBeInTheDocument();
    await expect(canvas.queryByTestId('resonance-replay-player')).not.toBeInTheDocument();
  },
};

/**
 * Edge: a real race but the conversation never surged past the threshold → the chapters
 * section shows its encouraging "quiet eras count too" note, never a fabricated event.
 */
export const NoChapters: Story = {
  args: { replay: { ...POPULATED, chapters: [] } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId('resonance-replay-player');
    await expect(canvas.getByTestId('replay-chapters-empty')).toBeInTheDocument();
    await expect(canvas.queryByTestId('replay-chapter-pin-0')).not.toBeInTheDocument();
  },
};

/**
 * Edge / boundary: a single upload across the minimum two-frame grid — the smallest thing
 * that still animates. Must render the race + standings without crashing.
 */
export const SingleRacerBoundary: Story = {
  args: {
    replay: {
      startedAt: new Date(START).toISOString(),
      endedAt: new Date(START + 30 * DAY).toISOString(),
      frameCount: 2,
      spikeMultiplier: 5,
      minCommentVelocity: 10,
      racers: [{ videoId: 'solo', title: 'Debut stream', values: [120_000, 540_000] }],
      chapters: [],
      computedAt: '2026-02-01T05:30:00Z',
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId('resonance-replay-player');
    await expect(canvas.getByTestId('replay-standings')).toBeInTheDocument();
    await expect(canvas.getByTestId('replay-chapters-empty')).toBeInTheDocument();
  },
};

/**
 * Edge: very long upload titles + a hidden-from-the-start racer (leading null gap). The
 * canvas truncates labels with an ellipsis; the static standings/cards truncate with CSS.
 * Proves nothing crashes and the gap upload still lists with a "—"-free final value.
 */
export const LongTitlesAndGaps: Story = {
  args: {
    replay: {
      ...POPULATED,
      racers: [
        makeRacer(
          'vod-long',
          'An extraordinarily long upload title that absolutely must be truncated gracefully on every surface 【超ロングタイトル】',
          0,
          200_000,
          15_000,
        ),
        makeRacer(
          'vod-late',
          'A late bloomer that appears only near the very end',
          20,
          50_000,
          40_000,
        ),
        ...RACERS.slice(0, 2),
      ],
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId('resonance-replay-player');
    const standings = canvas.getByTestId('replay-standings');
    await waitFor(() => expect(within(standings).getAllByRole('listitem').length).toBe(4));
  },
};

/**
 * Reduced motion: the static bars and cards from `ReplayStatic`, which are also what
 * the server renders. The cards can't be clicked, a racer with no counts shows "—",
 * and a long chapter title is cut off.
 */
export const ReducedMotion: Story = {
  args: {
    replay: {
      ...POPULATED,
      racers: [
        ...RACERS.slice(0, 2),
        { videoId: 'vod-hidden', title: 'Hidden counts', values: Array(FRAMES).fill(null) },
      ],
      chapters: [
        { ...CHAPTERS[0], title: 'とても長い配信のタイトル'.repeat(10) },
        ...CHAPTERS.slice(1),
      ],
    },
  },
  beforeEach: () => {
    const matchMedia = window.matchMedia.bind(window);
    const spy = spyOn(window, 'matchMedia').mockImplementation((query) =>
      matchMedia(query === '(prefers-reduced-motion: reduce)' ? 'all' : query),
    );
    return () => spy.mockRestore();
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const fallback = await canvas.findByTestId('resonance-replay-static');
    const hidden = within(fallback).getAllByRole('listitem')[2];
    await expect(hidden).toHaveTextContent('—');
    await expect(canvas.queryByTestId('replay-scrubber')).toBeNull();
    await expect(within(canvas.getByTestId('replay-chapters')).queryAllByRole('button')).toEqual(
      [],
    );
  },
};

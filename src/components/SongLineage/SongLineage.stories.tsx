import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import ja from '@/i18n/dictionaries/ja.json';

import { type LineageCardData, SongLineage } from './SongLineage';

const makeCard = (
  overrides: Partial<LineageCardData> & Pick<LineageCardData, 'id'>,
): LineageCardData => ({
  title: `フォニイ / covered by somebody (${overrides.id})`,
  kind: 'cover',
  startedAt: '2023-06-01T12:00:00.000Z',
  durationMin: 4,
  viewCount: 250_000,
  likeCount: 12_000,
  commentCount: 800,
  talents: [{ name: 'Hoshimachi Suisei', color: '#5fd0ff' }],
  isPioneer: false,
  yearLabel: null,
  ...overrides,
});

/** Chrono view: pioneer first, a mid-year follow-up, a collab, a new-year entry. */
const CHRONO: LineageCardData[] = [
  makeCard({
    id: 'pioneer1',
    startedAt: '2022-03-10T12:00:00.000Z',
    isPioneer: true,
    yearLabel: 2022,
    viewCount: 90_000,
  }),
  makeCard({
    id: 'follow01',
    startedAt: '2022-11-02T12:00:00.000Z',
    talents: [{ name: 'Gawr Gura', color: '#5f8cff' }],
    viewCount: 4_200_000,
  }),
  makeCard({
    id: 'collab01',
    startedAt: '2023-04-05T12:00:00.000Z',
    yearLabel: 2023,
    talents: [
      { name: 'Usada Pekora', color: '#64b5f6' },
      { name: 'Shiranui Flare', color: '#ff7043' },
      { name: 'Houshou Marine', color: '#d32f2f' },
    ],
    likeCount: null,
    commentCount: null,
  }),
];

/** The same cards re-ordered by views — the UI must not change in any way. */
const BY_VIEWS: LineageCardData[] = [
  { ...CHRONO[1], yearLabel: null },
  { ...CHRONO[2], yearLabel: null },
  { ...CHRONO[0], yearLabel: null },
];

const ORIGINAL = makeCard({
  id: 'origver1',
  title: 'フォニイ (Original MV)',
  kind: 'original',
  startedAt: '2021-06-01T12:00:00.000Z',
  talents: [{ name: 'Hoshimachi Suisei', color: '#5fd0ff' }],
});

/**
 * No-shaming hard gate: no ordinal/rank text anywhere in the lineage — no
 * "#1", no "1位", no "1st/2nd/3rd" — and the `<ol>` renders without visible
 * list markers. Years ("2022") and compact counts ("4.2M") must NOT trip it.
 */
async function expectNoOrdinals(canvasElement: HTMLElement) {
  const text = canvasElement.textContent ?? '';
  await expect(text).not.toMatch(/#\d/);
  await expect(text).not.toMatch(/\d+位/);
  await expect(text).not.toMatch(/\b\d+(st|nd|rd|th)\b/);
  const list = canvasElement.querySelector('ol');
  if (list) await expect(list.className).toContain('list-none');
}

const meta = {
  title: 'Music/SongLineage',
  component: SongLineage,
  parameters: { layout: 'fullscreen', nextjs: { appDirectory: true } },
  decorators: [
    (Story) => (
      <div className="bg-[#0b0b14] p-8 text-white" style={{ maxWidth: 720 }}>
        <Story />
      </div>
    ),
  ],
  args: { pinned: [], entries: CHRONO, locale: 'en' as const },
} satisfies Meta<typeof SongLineage>;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * Populated chrono lineage with a pinned original: year dividers, exactly one
 * pioneer badge (on the chronologically first cover), collab cards naming every
 * participant with a brand-color dot — and zero ordinals.
 */
export const Default: Story = {
  args: { pinned: [ORIGINAL] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // Pinned original renders above the list, labeled as the original.
    await expect(canvas.getByTestId('lineage-original-origver1')).toBeVisible();
    // "Original song" appears as the pinned section heading AND the card's kind badge.
    await expect(canvas.getAllByText('Original song').length).toBeGreaterThanOrEqual(2);
    // Cards in chrono order, each equally structured.
    await expect(canvas.getByTestId('lineage-card-pioneer1')).toBeVisible();
    // Exactly one pioneer badge, on the chronologically first cover.
    const pioneers = canvas.getAllByTestId('lineage-pioneer');
    await expect(pioneers.length).toBe(1);
    await expect(canvas.getByTestId('lineage-card-pioneer1')).toContainElement(pioneers[0]);
    // Year dividers for 2022 and 2023, once each.
    await expect(canvas.getByTestId('lineage-year-2022')).toBeVisible();
    await expect(canvas.getByTestId('lineage-year-2023')).toBeVisible();
    // The collab card names every participant.
    const collab = canvas.getByTestId('lineage-card-collab01');
    await expect(collab).toHaveTextContent('Usada Pekora');
    await expect(collab).toHaveTextContent('Shiranui Flare');
    await expect(collab).toHaveTextContent('Houshou Marine');
    // Hidden like/comment counts render "—", never 0.
    await expect(canvas.getByTestId('lineage-likes-collab01')).toHaveTextContent('—');
    // No-shaming: no ordinals anywhere, no visible list markers.
    await expectNoOrdinals(canvasElement);
  },
};

/**
 * Views sort (opt-in): the SAME cards, identical markup and classes — no rank
 * numbers, no comparison bars, no emphasis on the top entry — and the pioneer
 * badge stays on the chronologically first cover even though it now sits last.
 */
export const ViewsSorted: Story = {
  args: { entries: BY_VIEWS },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // No year dividers in a non-chronological order.
    await expect(canvasElement.querySelector('[data-testid^="lineage-year-"]')).toBeNull();
    // Pioneer badge still sits on the chronologically first video (now last).
    const pioneers = canvas.getAllByTestId('lineage-pioneer');
    await expect(pioneers.length).toBe(1);
    await expect(canvas.getByTestId('lineage-card-pioneer1')).toContainElement(pioneers[0]);
    // Identical card UI across the list: every article shares one class string,
    // so the most-viewed card cannot be bigger, brighter, or barred.
    const cards = Array.from(canvasElement.querySelectorAll('ol article'));
    await expect(cards.length).toBe(3);
    const classNames = new Set(cards.map((card) => card.className));
    await expect(classNames.size).toBe(1);
    await expectNoOrdinals(canvasElement);
  },
};

/** A single cover: the lineage renders it plus the encouraging "starts here" note. */
export const SingleEntry: Story = {
  args: { entries: [CHRONO[0]] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('lineage-card-pioneer1')).toBeVisible();
    await expect(canvas.getByTestId('lineage-only-one')).toHaveTextContent(
      'Just this one for now — a new lineage may be starting right here.',
    );
    await expectNoOrdinals(canvasElement);
  },
};

/**
 * Every cover hidden by the default Shorts/karaoke filters: an encouraging
 * notice plus the toggle shortcuts — a guide, never a dead end (and never 404).
 */
export const AllHiddenByFilters: Story = {
  args: {
    entries: [],
    hiddenCount: 3,
    emptyShortcuts: [
      { label: 'Include Shorts', href: '/en/music/songs/phony?shorts=include' },
      { label: 'Include karaoke lives', href: '/en/music/songs/phony?karaoke=1' },
    ],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const empty = canvas.getByTestId('song-lineage-empty');
    await expect(empty).toHaveTextContent('hidden by default');
    const shortcuts = canvas.getAllByTestId('song-lineage-shortcut');
    await expect(shortcuts.length).toBe(2);
    await expect(shortcuts[0]).toHaveAttribute('href', '/en/music/songs/phony?shorts=include');
  },
};

/** Edge: only an original exists — pinned card + a hopeful no-covers note. */
export const OnlyOriginal: Story = {
  args: { pinned: [ORIGINAL], entries: [], hiddenCount: 0 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('lineage-original-origver1')).toBeVisible();
    await expect(canvas.getByTestId('song-lineage-empty')).toHaveTextContent(
      'No covers yet — the original stands alone for now',
    );
    // Nothing is hidden, so no toggle shortcuts are offered.
    await expect(canvas.queryByTestId('song-lineage-shortcut')).not.toBeInTheDocument();
    await expectNoOrdinals(canvasElement);
  },
};

/**
 * A 踊ってみた entry in the lineage (#187): its badge reads the distinct `dance` label
 * (踊ってみた / Dance cover), never collapsing into 歌ってみた, while sung covers keep theirs.
 * No-shaming still holds — the dance badge is a kind, never a rank.
 */
export const WithDanceCover: Story = {
  args: {
    entries: [
      CHRONO[0],
      makeCard({
        id: 'dance001',
        title: '【踊ってみた】フォニイ / covered by somebody',
        kind: 'dance',
        startedAt: '2022-08-01T12:00:00.000Z',
      }),
    ],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // The dance entry shows its own badge; the sung cover still shows "Cover".
    await expect(canvas.getByText('Dance cover')).toBeVisible();
    await expect(canvas.getByText('Cover')).toBeVisible();
    await expectNoOrdinals(canvasElement);
  },
};

/** Dance badge in Japanese: reads 踊ってみた, not 歌ってみた. */
export const DanceLocalized: Story = {
  args: {
    entries: [
      makeCard({
        id: 'jadance1',
        title: '【踊ってみた】フォニイ',
        kind: 'dance',
        yearLabel: 2022,
      }),
    ],
    locale: 'ja',
    labels: ja.music.songHub.lineage,
    cardLabels: ja.music.card,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText('踊ってみた')).toBeVisible();
    await expect(canvas.queryByText('歌ってみた')).not.toBeInTheDocument();
  },
};

/** Japanese locale: dictionary labels + Intl formatting for ja. */
export const Localized: Story = {
  args: {
    pinned: [ORIGINAL],
    entries: [CHRONO[0]],
    locale: 'ja',
    labels: ja.music.songHub.lineage,
    cardLabels: ja.music.card,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('lineage-pioneer')).toHaveTextContent('最初にカバー');
    // Heading + the pinned card's kind badge both read オリジナル曲.
    await expect(canvas.getAllByText('オリジナル曲').length).toBeGreaterThanOrEqual(2);
    await expect(canvas.getByTestId('lineage-only-one')).toHaveTextContent(
      '今はこの1本。ここから新しい系譜が始まるかもしれません。',
    );
  },
};

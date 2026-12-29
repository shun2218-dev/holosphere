import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { useState } from 'react';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';

import { TalentTheme } from '@/components/TalentTheme/TalentTheme';
import { PageContainer } from '@/components/ui/PageContainer';
import { TALENTS } from '@/data/hololive';
import { talentTheme } from '@/domain/talent/talent-theme';
import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';

import { type SongGroupView, type SongRowView, TalentSongList } from './TalentSongList';

const SUISEI = TALENTS.find((talent) => talent.id === 'hoshimachi-suisei')?.color ?? '';
const MIO = TALENTS.find((talent) => talent.id === 'mio')?.color ?? '';
const l = ja.music.talent.list;
const e = en.music.talent.list;
const BASE = '/ja/talents/hoshimachi-suisei/music';

const row = (
  id: string,
  title: string,
  over: Partial<SongRowView> & {
    target?: string;
    remaining?: string;
    progress?: number;
    eta?: string;
  } = {},
): SongRowView => {
  const {
    target = '200万まで',
    remaining = 'あと56.3万',
    progress = 0.44,
    eta = null,
    ...rest
  } = over;
  return {
    id,
    title,
    kind: 'オリジナル曲',
    original: true,
    date: '10月24日',
    host: null,
    views: '143.7万回',
    viewsHidden: null,
    gain: '+4.2万',
    milestone: { label: target, remaining, progress, near: progress >= 0.9, eta },
    hub: { label: 'この曲のページ（動画2本）', href: '/ja/music/songs/x' },
    ...rest,
  };
};

const IDS = [
  '2Z6f4XNNOls',
  'kPqmld3_lSs',
  'M1GYqy0tHV0',
  'di9NZ6ja_mE',
  'DeAD2b1x3tQ',
  '2wClKY6mmyU',
  '1YrG2WGeIJo',
  'U7jrogmL3Ko',
  'Jz2SeJDfml8',
  'pTwFsTxsf4w',
  'TbhDIlbj64Q',
  'VPhLXeU25KA',
  'FVBQM1Y7ukg',
  'UpEPkPg8YP4',
  'jMSXPPSmsVo',
  'JXvOlJOGU5Y',
  'UYEZL13MUFk',
  'BerwUFzdj4U',
  'lGQDHKzLznE',
  'UmN7Fr_Kf-8',
  'pEIo7LHOxK8',
];

/** 30 songs over three years, so 「もっと見る」 shows on both sizes. */
const many = (): SongGroupView[] => {
  const rows = Array.from({ length: 30 }, (_, i) =>
    row(i < IDS.length ? IDS[i] : `missing-${i}`, `歌 ${i + 1}`, {
      kind: i % 3 === 0 ? '歌ってみた' : 'オリジナル曲',
      original: i % 3 !== 0,
      hub:
        i % 3 === 0 ? { label: 'ほかの人の歌も見る（動画10本）', href: '/ja/music/songs/y' } : null,
    }),
  );
  return [
    { key: '2026', heading: '2026年', count: '8本', rows: rows.slice(0, 8) },
    { key: '2025', heading: '2025年', count: '11本', rows: rows.slice(8, 19) },
    { key: '2024', heading: '2024年', count: '11本', rows: rows.slice(19) },
  ];
};

const meta = {
  title: 'Talent/TalentSongList',
  component: TalentSongList,
  parameters: { layout: 'fullscreen', nextjs: { appDirectory: true } },
  args: {
    viewKey: BASE,
    heading: l.heading,
    locale: 'ja',
    tabs: [
      { id: 'songs', label: '歌', count: '30', href: BASE, active: true },
      { id: 'shorts', label: 'Shorts', count: '141', href: `${BASE}?tab=shorts`, active: false },
      { id: 'karaoke', label: '歌枠', count: '24', href: `${BASE}?tab=karaoke`, active: false },
    ],
    tabsLabel: l.tabsAria,
    chips: [
      { id: 'all', label: 'すべて', count: '30', href: BASE, active: true },
      {
        id: 'original',
        label: 'オリジナル曲',
        count: '20',
        href: `${BASE}?type=original`,
        active: false,
      },
      { id: 'cover', label: '歌ってみた', count: '10', href: `${BASE}?type=cover`, active: false },
      {
        id: 'solo',
        label: 'ソロ',
        count: '17',
        href: `${BASE}?mode=solo`,
        active: false,
        gapBefore: true,
      },
      { id: 'collab', label: 'コラボ', count: '13', href: `${BASE}?mode=collab`, active: false },
    ],
    chipsLabel: l.filtersAria,
    sort: {
      label: l.sort,
      options: [
        { id: 'new', label: '新しい順', href: BASE, active: true },
        { id: 'views', label: 'よく見られている順', href: `${BASE}?sort=views`, active: false },
        { id: 'gain', label: 'この7日で伸びた順', href: `${BASE}?sort=gain`, active: false },
      ],
    },
    search: {
      action: BASE,
      q: '',
      hidden: [],
      label: l.search,
      submit: l.searchSubmit,
      clearText: l.clearText,
    },
    columns: l.columns,
    gainLabels: { window: l.gainWindow, none: l.gainNone },
    groups: many(),
    total: 30,
    moreLabel: l.more,
    moreFailed: l.moreFailed,
    moreRetry: l.moreRetry,
    empty: { text: l.empty, clear: null },
  },
  decorators: [
    (Story) => (
      <TalentTheme theme={talentTheme(SUISEI)}>
        <div className="min-h-screen">
          <PageContainer gap="md">
            <Story />
          </PageContainer>
        </div>
      </TalentTheme>
    ),
  ],
} satisfies Meta<typeof TalentSongList>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Many songs, by year. 「もっと見る」 adds rows. */
export const Populated: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('talent-songs-tab-songs')).toHaveAttribute(
      'aria-current',
      'page',
    );
    await expect(canvas.getByRole('heading', { level: 3, name: /2026年/ })).toBeVisible();
    // The chosen chip is square, with a ✓ besides the accent (#522).
    const chosen = canvas.getByTestId('talent-songs-chip-all');
    await expect(within(chosen).getByTestId('icon-check')).toBeVisible();
    await expect(getComputedStyle(chosen).borderRadius).toBe('0px');
    // 24 rows on a PC at first; the phone hides 12 of them with CSS.
    await expect(canvasElement.querySelectorAll('[data-song-row]')).toHaveLength(24);
    await userEvent.click(canvas.getByTestId('talent-songs-more'));
    await expect(canvasElement.querySelectorAll('[data-song-row]')).toHaveLength(30);
    // Focus goes on to the first new row.
    await waitFor(() =>
      expect(document.activeElement).toBe(
        canvasElement.querySelector('[data-song-row="24"] [data-song-title]'),
      ),
    );
    // Gone on a PC; a phone, 12 rows at a time, still has some to show.
    await expect(canvas.getByTestId('talent-songs-more')).not.toBeVisible();
    await expect(canvas.queryByTestId('talent-songs-more-batch')).toBeNull();
  },
};

const SHORTS_TABS = [
  { id: 'songs', label: '歌', count: '30', href: BASE, active: false },
  { id: 'shorts', label: 'Shorts', count: '141', href: `${BASE}?tab=shorts`, active: true },
  { id: 'karaoke', label: '歌枠', count: '24', href: `${BASE}?tab=karaoke`, active: false },
];
// Shorts have a badge of their own, so there are no kind chips here.
const SHORTS_CHIPS = [
  { id: 'all', label: 'すべて', count: '141', href: `${BASE}?tab=shorts`, active: true },
  {
    id: 'solo',
    label: 'ソロ',
    count: '120',
    href: `${BASE}?tab=shorts&mode=solo`,
    active: false,
    gapBefore: true,
  },
  {
    id: 'collab',
    label: 'コラボ',
    count: '21',
    href: `${BASE}?tab=shorts&mode=collab`,
    active: false,
  },
];

const ROWS_HREF = '/ja/talents/hoshimachi-suisei/music/rows?tab=shorts';

/** The next batch the rows endpoint sends: 2023's Shorts, 24 of them. */
const nextBatch = (): SongGroupView[] => [
  {
    key: '2023',
    heading: '2023年',
    count: '24本',
    rows: Array.from({ length: 24 }, (_, i) =>
      row(`next-${i}`, `Short ${31 + i}`, { kind: 'Shorts', original: false, hub: null }),
    ),
  },
];

/** Stands in for `fetch` while the story runs, and puts it back after. */
const mockFetch = (respond: () => Promise<Response>) => {
  const spy = fn(respond);
  const real = globalThis.fetch;
  globalThis.fetch = spy as unknown as typeof fetch;
  return { spy, restore: () => (globalThis.fetch = real) };
};

/**
 * A long Shorts tab: every row says Shorts, and there are no kind chips. The page
 * sends the first batch (30 rows here, 96 on the site); past it, 「もっと見る」
 * fetches the next batch only, adds it, and moves focus to its first row.
 */
export const MoreFromServer: Story = {
  args: {
    tabs: SHORTS_TABS,
    chips: SHORTS_CHIPS,
    groups: many().map((group) => ({
      ...group,
      // A Short has no song page link.
      rows: group.rows.map((r) => ({ ...r, kind: 'Shorts', original: false, hub: null })),
    })),
    total: 54,
    rowsHref: ROWS_HREF,
  },
  beforeEach: () => {
    const { restore } = mockFetch(async () => Response.json({ groups: nextBatch(), next: null }));
    return restore;
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const spy = globalThis.fetch as unknown as ReturnType<typeof fn>;
    await expect(canvas.queryByRole('link', { name: /オリジナル曲/ })).toBeNull();
    await expect(canvas.getAllByText('Shorts').length).toBeGreaterThan(24);
    // The first press shows the rest of the first batch; nothing is fetched.
    await userEvent.click(canvas.getByTestId('talent-songs-more'));
    await expect(canvasElement.querySelectorAll('[data-song-row]')).toHaveLength(30);
    await expect(spy).not.toHaveBeenCalled();
    // The next one fetches the next batch, from where the first one ended.
    await userEvent.click(canvas.getByTestId('talent-songs-more'));
    await waitFor(() => expect(canvasElement.querySelectorAll('[data-song-row]')).toHaveLength(54));
    await expect(spy.mock.calls[0][0]).toBe(`${ROWS_HREF}&from=30`);
    await waitFor(() =>
      expect(document.activeElement).toBe(
        canvasElement.querySelector('[data-song-row="30"] [data-song-title]'),
      ),
    );
    await expect(canvas.getByRole('heading', { level: 3, name: /2023年/ })).toBeVisible();
    await expect(canvas.getByTestId('talent-songs-more')).not.toBeVisible();
  },
};

/** Scrolled: the songs pass under the stuck controls, and none show through (#530). */
export const StuckControls: Story = {
  beforeEach: () => () => window.scrollTo(0, 0),
  play: async ({ canvasElement }) => {
    const controls = within(canvasElement).getByTestId('talent-songs-controls');
    window.scrollTo(0, 400);
    await waitFor(() => expect(controls.getBoundingClientRect().top).toBe(0));
    const band = getComputedStyle(controls, '::before');
    await waitFor(() => expect(band.opacity).toBe('1'));
    // No alpha in either: the colour itself, and the shadow that carries it sideways.
    await expect(band.backgroundColor).toMatch(/^rgb\(/);
    await expect(band.boxShadow).toContain(`${band.backgroundColor} 0px 0px 0px`);
    const root = document.documentElement;
    await expect(root.scrollWidth).toBeLessThanOrEqual(root.clientWidth);
  },
};

/** The same on a phone, where the controls are tallest. */
export const StuckControlsOnAPhone: Story = {
  ...StuckControls,
  globals: { viewport: { value: 'mobile1' } },
};

/** Resolves the batch the story is waiting on. */
let releaseBatch: () => void = () => {};

/** Presses 「もっと見る」 through the rows already here, until a fetch fails. */
const pressUntilFailed = async (canvasElement: HTMLElement) => {
  const canvas = within(canvasElement);
  const button = canvas.getByTestId('talent-songs-more');
  // 12 rows at a time on a phone and 24 on a PC, of the 30 here.
  const presses = window.matchMedia('(min-width: 1024px)').matches ? 2 : 3;
  for (let i = 0; i < presses; i += 1) {
    button.focus();
    await userEvent.click(button);
  }
  await waitFor(() => expect(canvas.getByTestId('error-band')).toBeVisible());
  return { canvas, button };
};

/**
 * The next batch can't be loaded (#528): a band over the button, whose label says what
 * it does next. The rows and the focus stay, and the button doesn't move.
 */
export const MoreFailed: Story = {
  args: MoreFromServer.args,
  beforeEach: () => {
    const { restore } = mockFetch(async () => new Response('', { status: 503 }));
    return () => {
      restore();
      window.scrollTo(0, 0);
    };
  },
  play: async ({ canvasElement, args }) => {
    const { canvas, button } = await pressUntilFailed(canvasElement);
    await expect(canvas.getByRole('status')).toHaveTextContent(args.moreFailed);
    await expect(canvasElement.querySelectorAll('[data-song-row]')).toHaveLength(30);
    await expect(button).toHaveAccessibleName(args.moreRetry);
    await expect(button).toHaveFocus();
    const band = canvas.getByTestId('error-band').getBoundingClientRect();
    await expect(band.bottom).toBeLessThan(button.getBoundingClientRect().top);
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
    // Failing again leaves the button where it is, and says so again.
    const top = button.getBoundingClientRect().top;
    const said = canvas.getByText(args.moreFailed);
    await userEvent.click(button);
    await waitFor(() => expect(canvas.getByText(args.moreFailed)).not.toBe(said));
    await expect(Math.abs(button.getBoundingClientRect().top - top)).toBeLessThanOrEqual(1);
    await expect(button).toHaveFocus();
  },
};

/** The first failure adds the band, and the page scrolls by its height: the button stays put. */
export const MoreFailedKeepsTheButtonInPlace: Story = {
  ...MoreFailed,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const button = canvas.getByTestId('talent-songs-more');
    // The rest of the rows here; the next press is the one that fails.
    await userEvent.click(button);
    button.focus();
    button.scrollIntoView({ block: 'center' });
    const top = button.getBoundingClientRect().top;
    await userEvent.click(button);
    await waitFor(() => expect(canvas.getByTestId('error-band')).toBeVisible());
    await expect(Math.abs(button.getBoundingClientRect().top - top)).toBeLessThanOrEqual(1);
  },
};

export const MoreFailedOnAPhone: Story = {
  ...MoreFailed,
  globals: { viewport: { value: 'mobile1' } },
};

/** On a red talent's page, where the accent is almost the same red as the band's line. */
export const MoreFailedOnRed: Story = {
  ...MoreFailed,
  decorators: [
    (Story) => (
      <TalentTheme theme={talentTheme(MIO)}>
        <Story />
      </TalentTheme>
    ),
  ],
};

export const MoreFailedInEnglishOnAPhone: Story = {
  ...MoreFailed,
  args: {
    ...MoreFromServer.args,
    locale: 'en',
    moreLabel: e.more,
    moreFailed: e.moreFailed,
    moreRetry: e.moreRetry,
  },
  globals: { viewport: { value: 'mobile1' } },
};

/** Fails once, then waits until the story lets the batch through. */
const failThenWait = () => {
  let calls = 0;
  const { restore } = mockFetch(() => {
    calls += 1;
    if (calls === 1) return Promise.resolve(new Response('', { status: 503 }));
    return new Promise<Response>((resolve) => {
      releaseBatch = () => resolve(Response.json({ groups: nextBatch(), next: null }));
    });
  });
  return restore;
};

/** Trying again: the band stays, dimmed, and a ring turns after the button's label. */
export const MoreRetrying: Story = {
  args: MoreFromServer.args,
  beforeEach: failThenWait,
  play: async ({ canvasElement }) => {
    const { canvas, button } = await pressUntilFailed(canvasElement);
    await userEvent.click(button);
    await waitFor(() => expect(button).toHaveAttribute('aria-busy', 'true'));
    await expect(button).toHaveAccessibleName(l.moreRetry);
    await expect(button).toHaveFocus();
    const ring = button.querySelector('.link-pending-ring') as HTMLElement;
    await waitFor(() => expect(getComputedStyle(ring).opacity).toBe('1'));
    const band = canvas.getByTestId('error-band');
    await waitFor(() => expect(getComputedStyle(band).opacity).toBe('0.55'));
  },
};

/** It worked the second time: the band goes, and focus moves to the first new row. */
export const MoreRetrySucceeds: Story = {
  args: MoreFromServer.args,
  beforeEach: failThenWait,
  play: async ({ canvasElement }) => {
    const { canvas, button } = await pressUntilFailed(canvasElement);
    await userEvent.click(button);
    await waitFor(() => expect(button).toHaveAttribute('aria-busy', 'true'));
    releaseBatch();
    await waitFor(() =>
      expect(document.activeElement).toBe(
        canvasElement.querySelector('[data-song-row="30"] [data-song-title]'),
      ),
    );
    await expect(canvas.queryByTestId('error-band')).toBeNull();
  },
};

/**
 * The list changed between two requests, so the batch repeats rows already shown
 * and ends sooner than the count said: each row is shown once, and 「もっと見る」
 * goes away when the server says there is nothing after it.
 */
export const MoreEndsEarly: Story = {
  args: { ...MoreFromServer.args, total: 141 },
  beforeEach: () => {
    const { restore } = mockFetch(async () =>
      Response.json({
        groups: [
          // The last two rows of the first batch again, then two new ones.
          { ...many()[2], rows: many()[2].rows.slice(-2) },
          { ...nextBatch()[0], rows: nextBatch()[0].rows.slice(0, 2) },
        ],
        next: null,
      }),
    );
    return restore;
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByTestId('talent-songs-more'));
    await userEvent.click(canvas.getByTestId('talent-songs-more'));
    await waitFor(() => expect(canvasElement.querySelectorAll('[data-song-row]')).toHaveLength(32));
    const ids = [...canvasElement.querySelectorAll('[data-song-row]')].map((row) =>
      row.getAttribute('data-testid'),
    );
    await expect(new Set(ids).size).toBe(ids.length);
    await expect(canvas.queryByTestId('talent-songs-more')).toBeNull();
  },
};

/**
 * The reader moved on while the batch was loading: the rows come in, and focus
 * stays where they went.
 */
export const FocusStaysWhenReaderMovedOn: Story = {
  args: MoreFromServer.args,
  beforeEach: () => {
    const { restore } = mockFetch(
      () =>
        new Promise<Response>((resolve) => {
          releaseBatch = () => resolve(Response.json({ groups: nextBatch(), next: null }));
        }),
    );
    return restore;
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByTestId('talent-songs-more'));
    await userEvent.click(canvas.getByTestId('talent-songs-more'));
    await waitFor(() =>
      expect(canvas.getByTestId('talent-songs-more')).toHaveAttribute('aria-busy', 'true'),
    );
    const chip = canvas.getByTestId('talent-songs-chip-solo');
    chip.focus();
    releaseBatch();
    await waitFor(() => expect(canvasElement.querySelectorAll('[data-song-row]')).toHaveLength(54));
    await expect(document.activeElement).toBe(chip);
  },
};

/** 歌枠: its rows say 歌枠, whatever their tags say. */
export const KaraokeTab: Story = {
  args: {
    tabs: [
      { id: 'songs', label: '歌', count: '30', href: BASE, active: false },
      { id: 'karaoke', label: '歌枠', count: '2', href: `${BASE}?tab=karaoke`, active: true },
    ],
    chips: [{ id: 'all', label: 'すべて', count: '2', href: `${BASE}?tab=karaoke`, active: true }],
    groups: [
      {
        key: '2026',
        heading: '2026年',
        count: '2本',
        rows: [
          row('UpEPkPg8YP4', '【歌枠】冬のうた / 星街すいせい', {
            kind: '歌枠',
            original: false,
            hub: null,
            views: '38.2万回',
            target: '50万まで',
            remaining: 'あと11.8万',
            progress: 0.71,
          }),
          row('U7jrogmL3Ko', '【#歌枠】リクエスト', { kind: '歌枠', original: false, hub: null }),
        ],
      },
    ],
    total: 2,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByText('歌枠').length).toBeGreaterThanOrEqual(3);
    await expect(canvas.queryByText('歌ってみた')).toBeNull();
  },
};

/**
 * A new view (another chip here): the rows start over, and the controls stay, so
 * the chip the reader chose keeps focus.
 */
export const ViewChangeKeepsFocus: Story = {
  args: { total: 30 },
  render: function Render(args) {
    const [view, setView] = useState<'all' | 'cover'>('all');
    const chips = args.chips.map((chip) => ({
      ...chip,
      href: '#',
      active: chip.id === view,
    }));
    return (
      <div
        onClickCapture={(event) => {
          const chip = (event.target as HTMLElement).closest('[data-testid^="talent-songs-chip-"]');
          if (!chip) return;
          event.preventDefault();
          setView(chip.getAttribute('data-testid')?.endsWith('cover') ? 'cover' : 'all');
        }}
      >
        <TalentSongList
          {...args}
          viewKey={`${BASE}?view=${view}`}
          chips={chips}
          groups={view === 'all' ? args.groups : args.groups.slice(0, 1)}
          total={view === 'all' ? 30 : 8}
        />
      </div>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByTestId('talent-songs-more'));
    await expect(canvasElement.querySelectorAll('[data-song-row]')).toHaveLength(30);
    const cover = canvas.getByTestId('talent-songs-chip-cover');
    cover.focus();
    await userEvent.keyboard('{Enter}');
    // The rows started over (8 now), and focus is still on the chip.
    await waitFor(() => expect(canvasElement.querySelectorAll('[data-song-row]')).toHaveLength(8));
    await expect(canvas.getByTestId('talent-songs-chip-cover')).toBe(cover);
    await expect(document.activeElement).toBe(cover);
  },
};

/** A few songs: no 「もっと見る」. */
export const Few: Story = {
  args: {
    groups: [
      {
        key: '2026',
        heading: '2026年',
        count: '2本',
        rows: [
          row('2Z6f4XNNOls', 'Going My Way / AZKi × 星街すいせい'),
          row('di9NZ6ja_mE', 'Chatter Chatter / 星街すいせい × 宝鐘マリン', {
            host: { label: '宝鐘マリンのチャンネル', href: '/ja/talents/houshou-marine' },
            views: '492万回',
            target: '500万まで',
            remaining: 'あと8万',
            progress: 0.92,
          }),
        ],
      },
    ],
    total: 2,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByTestId('talent-songs-more')).toBeNull();
    await expect(canvas.getByText('宝鐘マリンのチャンネル')).toHaveAttribute(
      'href',
      '/ja/talents/houshou-marine',
    );
  },
};

/**
 * The edges: one song, a very long title, a hidden view count ("—", never 0), a
 * song past 2億 (there is always a next milestone), and a song with no page of its own. Sorted by
 * views, so not cut by year.
 */
export const EdgeCases: Story = {
  args: {
    sort: {
      label: l.sort,
      options: [
        { id: 'new', label: '新しい順', href: BASE, active: false },
        { id: 'views', label: 'よく見られている順', href: `${BASE}?sort=views`, active: true },
      ],
    },
    groups: [
      {
        key: 'all',
        heading: null,
        count: null,
        rows: [
          row('lGQDHKzLznE', 'ビビデバ', {
            date: '2024年3月22日',
            views: '2.05億回',
            target: '2.5億まで',
            remaining: 'あと4,500万',
            progress: 0.1,
            hub: null,
          }),
          row('missing', 'とても長い曲名'.repeat(10), {
            kind: '歌ってみた',
            original: false,
            date: '2019年1月1日',
            views: '—',
            viewsHidden: l.viewsHidden,
            milestone: null,
            hub: { label: 'ほかの人の歌も見る（動画128本）', href: '/ja/music/songs/z' },
          }),
        ],
      },
    ],
    total: 2,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole('heading', { level: 3 })).toBeNull();
    await expect(canvas.getByTestId('talent-song-views-missing')).toHaveTextContent('—');
    await expect(canvas.getByTestId('talent-song-views-missing')).toHaveTextContent(l.viewsHidden);
    await expect(canvas.getByTestId('talent-song-milestone-lGQDHKzLznE')).toHaveTextContent(
      '2.5億まで',
    );
    await expect(canvas.queryByTestId('talent-song-milestone-missing')).toBeNull();
  },
};

/**
 * 「この7日で伸びた順」 (#432): one list, most gained first. Songs close to their next
 * milestone say about how many days at this pace; a song with no record 7 days ago
 * shows 「—」 (read out as such) and comes last.
 */
export const SortedByGain: Story = {
  args: {
    sort: {
      label: l.sort,
      options: [
        { id: 'new', label: '新しい順', href: BASE, active: false },
        { id: 'views', label: 'よく見られている順', href: `${BASE}?sort=views`, active: false },
        { id: 'gain', label: 'この7日で伸びた順', href: `${BASE}?sort=gain`, active: true },
      ],
    },
    groups: [
      {
        key: 'all',
        heading: null,
        count: null,
        rows: [
          row('VPhLXeU25KA', '綺麗事', {
            date: '2025年5月19日',
            views: '992.5万回',
            gain: '+7万',
            target: '1,000万まで',
            remaining: 'あと7.5万',
            progress: 0.925,
            eta: 'いまの伸びなら約8日',
          }),
          row('di9NZ6ja_mE', 'Chatter Chatter / 星街すいせい × 宝鐘マリン', {
            date: '2026年2月28日',
            views: '492万回',
            gain: '+3.1万',
            target: '500万まで',
            remaining: 'あと8万',
            progress: 0.92,
            eta: 'いまの伸びなら約19日',
          }),
          // Close, but too slow for an estimate.
          row('DeAD2b1x3tQ', '月に向かって撃て', {
            date: '2026年1月7日',
            views: '491.5万回',
            gain: '+120',
            target: '500万まで',
            remaining: 'あと8.5万',
            progress: 0.915,
          }),
          row('missing', '新しく取り込んだ歌', {
            date: '2026年12月1日',
            views: '1.2万回',
            gain: null,
            target: '10万まで',
            remaining: 'あと8.8万',
            progress: 0.12,
          }),
        ],
      },
    ],
    total: 4,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole('heading', { level: 3 })).toBeNull();
    await expect(canvas.getByTestId('talent-song-gain-VPhLXeU25KA')).toHaveTextContent('+7万');
    await expect(canvas.getByTestId('talent-song-gain-missing')).toHaveTextContent(l.gainNone);
    // On a phone the 「—」 is followed by 「この7日」 for the eye, read out once as no record.
    const spoken = canvas.getByTestId('talent-song-views-missing').cloneNode(true) as HTMLElement;
    for (const hidden of spoken.querySelectorAll('[aria-hidden="true"]')) hidden.remove();
    await expect(spoken.textContent).toBe(`1.2万回${l.gainNone}`);
    await expect(canvas.getByTestId('talent-song-milestone-VPhLXeU25KA')).toHaveTextContent(
      'いまの伸びなら約8日',
    );
    await expect(canvas.getByTestId('talent-song-milestone-DeAD2b1x3tQ')).not.toHaveTextContent(
      'いまの伸びなら',
    );
  },
};

/** A search that finds nothing: say so, and offer to clear it. */
export const NothingMatches: Story = {
  args: {
    search: {
      action: BASE,
      q: 'ないきょく',
      hidden: [],
      label: l.search,
      submit: l.searchSubmit,
      clearText: l.clearText,
    },
    chips: [{ id: 'all', label: 'すべて', count: '0', href: BASE, active: true }],
    groups: [],
    total: 0,
    empty: { text: l.empty, clear: { label: l.clear, href: BASE } },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('talent-songs-empty')).toHaveTextContent(l.empty);
    await expect(canvas.getByRole('link', { name: l.clear })).toHaveAttribute('href', BASE);
  },
};

/** A dance-covers tab, shown only when they have some. */
export const DanceTab: Story = {
  args: {
    tabs: [
      { id: 'songs', label: '歌', count: '12', href: BASE, active: false },
      { id: 'dance', label: '踊ってみた', count: '1', href: `${BASE}?tab=dance`, active: true },
      { id: 'shorts', label: 'Shorts', count: '3', href: `${BASE}?tab=shorts`, active: false },
    ],
    chips: [{ id: 'all', label: 'すべて', count: '1', href: `${BASE}?tab=dance`, active: true }],
    groups: [
      {
        key: '2025',
        heading: '2025年',
        count: '1本',
        rows: [
          row('pTwFsTxsf4w', 'パンダヒーロー 踊ってみた', { kind: '踊ってみた', original: false }),
        ],
      },
    ],
    total: 1,
  },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTestId('talent-songs-tab-dance')).toHaveAttribute(
      'aria-current',
      'page',
    );
  },
};

const EN_BASE = '/en/talents/hoshimachi-suisei/music';

const inEnglish: Story['args'] = {
  viewKey: EN_BASE,
  heading: e.heading,
  locale: 'en',
  tabs: [
    { id: 'songs', label: e.tabs.songs, count: '30', href: EN_BASE, active: true },
    {
      id: 'shorts',
      label: e.tabs.shorts,
      count: '141',
      href: `${EN_BASE}?tab=shorts`,
      active: false,
    },
  ],
  tabsLabel: e.tabsAria,
  chips: [
    { id: 'all', label: e.all, count: '30', href: EN_BASE, active: true },
    { id: 'solo', label: e.solo, count: '17', href: `${EN_BASE}?mode=solo`, active: false },
    { id: 'collab', label: e.collab, count: '13', href: `${EN_BASE}?mode=collab`, active: false },
  ],
  chipsLabel: e.filtersAria,
  sort: {
    label: e.sort,
    options: [
      { id: 'new', label: e.sorts.new, href: EN_BASE, active: true },
      { id: 'views', label: e.sorts.views, href: `${EN_BASE}?sort=views`, active: false },
      { id: 'gain', label: e.sorts.gain, href: `${EN_BASE}?sort=gain`, active: false },
    ],
  },
  search: {
    action: EN_BASE,
    q: '',
    hidden: [],
    label: e.search,
    submit: e.searchSubmit,
    clearText: e.clearText,
  },
  columns: e.columns,
  gainLabels: { window: e.gainWindow, none: e.gainNone },
  groups: [
    {
      key: '2026',
      heading: '2026',
      count: '1 video',
      rows: [
        row('2Z6f4XNNOls', 'Going My Way / AZKi × 星街すいせい', {
          kind: 'Original song',
          date: 'Oct 24',
          views: '1.4M views',
          gain: '+42K',
          target: 'To 5M',
          remaining: '3.6M to go',
          hub: null,
        }),
      ],
    },
  ],
  total: 1,
  empty: { text: e.empty, clear: null },
};

/** In English. The sort is an icon, and its name is only read out (#520). */
export const InEnglish: Story = {
  args: inEnglish,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByText(e.sort)).toBeNull();
    await expect(canvas.getByRole('list', { name: e.sort })).toBeVisible();
  },
};

/** On a phone the icon lies over the select, so a press on it opens the select (#520). */
export const SortOnAPhone: Story = {
  globals: { viewport: { value: 'mobile1' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const select = canvas.getByRole('combobox', { name: l.sort });
    await expect(select).toBeVisible();
    const icon = canvas.getByTestId('icon-sort').getBoundingClientRect();
    const box = select.getBoundingClientRect();
    // The text starts after the icon. Safari only keeps to the padding with `appearance: none`.
    const style = getComputedStyle(select);
    await expect(style.appearance).toBe('none');
    await expect(icon.right).toBeLessThanOrEqual(box.left + Number.parseFloat(style.paddingLeft));
    await expect(
      document.elementFromPoint(icon.left + icon.width / 2, icon.top + icon.height / 2),
    ).toBe(select);
    await expect(
      Math.abs(icon.top + icon.height / 2 - (box.top + box.height / 2)),
    ).toBeLessThanOrEqual(1);
  },
};

export const InEnglishOnAPhone: Story = {
  args: inEnglish,
  globals: { viewport: { value: 'mobile1' } },
};

/** The × and 「探す」 are both 44px or more, and don't overlap (#525). */
export const Searched: Story = {
  args: {
    search: {
      action: BASE,
      q: 'とても長い曲名を入れたとき',
      hidden: [],
      label: l.search,
      submit: l.searchSubmit,
      clearText: l.clearText,
    },
  },
  play: async ({ canvasElement }) => {
    const form = within(within(canvasElement).getByTestId('talent-songs-search'));
    const clear = form.getByRole('button', { name: l.clearText }).getBoundingClientRect();
    const submit = form.getByRole('button', { name: l.searchSubmit }).getBoundingClientRect();
    for (const box of [clear, submit]) {
      await expect(box.width).toBeGreaterThanOrEqual(44);
      await expect(box.height).toBeGreaterThanOrEqual(44);
    }
    await expect(clear.right).toBeLessThanOrEqual(submit.left);
    await userEvent.click(form.getByRole('button', { name: l.clearText }));
    await expect(form.getByRole('searchbox')).toHaveFocus();
    await expect(form.getByRole('searchbox')).toHaveValue('');
  },
};

/** A kind and solo or collab can be chosen together: each has its ✓, and 「すべて」 has none (#522). */
export const TwoFiltersChosen: Story = {
  args: {
    chips: [
      { id: 'all', label: 'すべて', count: '30', href: BASE, active: false },
      {
        id: 'original',
        label: 'オリジナル曲',
        count: '8',
        href: `${BASE}?mode=collab`,
        active: true,
      },
      {
        id: 'cover',
        label: '歌ってみた',
        count: '5',
        href: `${BASE}?type=cover&mode=collab`,
        active: false,
      },
      {
        id: 'solo',
        label: 'ソロ',
        count: '12',
        href: `${BASE}?type=original&mode=solo`,
        active: false,
        gapBefore: true,
      },
      { id: 'collab', label: 'コラボ', count: '8', href: `${BASE}?type=original`, active: true },
    ],
    groups: many().slice(0, 1),
    total: 8,
  },
  play: async ({ canvasElement }) => {
    const chips = within(within(canvasElement).getByRole('list', { name: l.filtersAria }));
    await expect(chips.getAllByTestId('icon-check')).toHaveLength(2);
    for (const link of chips.getAllByRole('link')) {
      const chosen = /オリジナル曲|コラボ/.test(link.textContent ?? '');
      await expect(within(link).queryAllByTestId('icon-check')).toHaveLength(chosen ? 1 : 0);
      await expect(link.getAttribute('aria-current')).toBe(chosen ? 'true' : null);
      // As tall as the chips on /music.
      await expect(link.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    }
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};

/** The same on the narrowest phone, where the chips scroll sideways. */
export const TwoFiltersChosenPhone: Story = {
  ...TwoFiltersChosen,
  globals: { viewport: { value: 'mobile1' } },
};

/**
 * With the phone's box open there are two search boxes, but one is `display: none`, so a
 * screen reader hears the count once (#618).
 */
export const CountReadOutOnce: Story = {
  args: {
    search: {
      action: BASE,
      q: 'みこ',
      hidden: [],
      label: l.search,
      submit: l.searchSubmit,
      clearText: l.clearText,
      result: '3本',
    },
  },
  play: async ({ canvasElement }) => {
    const said = within(canvasElement).getAllByTestId('search-result');
    await expect(said).toHaveLength(2);
    await expect(said.filter((it) => it.checkVisibility())).toHaveLength(1);
  },
};

export const CountReadOutOnceOnAPhone: Story = {
  ...CountReadOutOnce,
  globals: { viewport: { value: 'mobile1' } },
};

/**
 * Typing in the small box: one ring over its border, in the focus colour (#632). The text is 16px,
 * so an iPhone doesn't zoom in. 「探す」 has its own ring, and then the box has none.
 */
export const FocusedSearch: Story = {
  play: async ({ canvasElement }) => {
    const form = within(canvasElement).getByTestId('talent-songs-search');
    const field = within(form).getByRole('searchbox');
    const height = form.getBoundingClientRect().height;
    await userEvent.click(field);
    await expect(getComputedStyle(field).fontSize).toBe('16px');
    await expect(getComputedStyle(form).outlineStyle).toBe('solid');
    await expect(getComputedStyle(field).outlineStyle).toBe('none');
    await expect(form.getBoundingClientRect().height).toBe(height);
    await userEvent.tab();
    await expect(within(form).getByRole('button', { name: l.searchSubmit })).toHaveFocus();
    await expect(getComputedStyle(form).outlineStyle).toBe('none');
    await userEvent.click(field);
  },
};

/** The same, opened on the narrowest phone, in English. */
export const FocusedSearchPhoneInEnglish: Story = {
  args: inEnglish,
  globals: { viewport: { value: 'mobile1' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: e.search }));
    const form = canvas.getByTestId('talent-songs-search-phone');
    await waitFor(() => expect(within(form).getByRole('searchbox')).toHaveFocus());
    await expect(getComputedStyle(form).outlineStyle).toBe('solid');
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};

import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import {
  buildCategoryTrends,
  CATEGORY_COLORS,
  CATEGORY_GROUP_COLORS,
  type CategoryTrendBucket,
  type CategoryTrends,
  GROUP_OUTLINE,
  GROUP_SEPARATOR,
  groupCategoryTrends,
} from '@/domain/tag/category-trends';
import type { Stream } from '@/domain/types';
import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';

import { GameCategoryTrends } from './GameCategoryTrends';

const make = (id: string, startedAt: string, tags: string[], durationMin = 60): Stream => ({
  id,
  title: id,
  hostId: 'x',
  startedAt,
  durationMin,
  kind: 'solo',
  participantIds: ['x'],
  tags,
});

const streams: Stream[] = [
  make('a', '2024-01-04T00:00:00Z', ['game']),
  make('b', '2024-01-20T00:00:00Z', ['singing_stream']),
  make('c', '2024-02-04T00:00:00Z', ['game']),
  make('d', '2024-02-10T00:00:00Z', ['chatting'], 76),
  make('e', '2024-03-10T00:00:00Z', ['cover']),
  make('f', '2024-03-11T00:00:00Z', ['asmr']),
  make('g', '2024-03-12T00:00:00Z', ['shorts'], 0),
];

const trendsOf = (input: readonly Stream[]) => ({
  week: buildCategoryTrends(input, 'week'),
  month: buildCategoryTrends(input, 'month'),
  year: buildCategoryTrends(input, 'year'),
});
const groupsOf = (input: readonly Stream[]) => {
  const { week, month, year } = trendsOf(input);
  return {
    week: groupCategoryTrends(week),
    month: groupCategoryTrends(month),
    year: groupCategoryTrends(year),
  };
};

const JA = { locale: 'ja', labels: ja.categoryTrends.chart } as const;
const EN = { locale: 'en', labels: en.categoryTrends.chart } as const;

const showGroups = (input = streams, language: typeof JA | typeof EN = JA) =>
  render(<GameCategoryTrends grouped trendsByGranularity={groupsOf(input)} {...language} />);

const legend = () =>
  within(screen.getByTestId('trends-legend'))
    .getAllByRole('listitem')
    .map((item) => item.textContent);

describe('<GameCategoryTrends />, with all ten categories', () => {
  it('keeps its own colours, without the groups’ outline or separators', () => {
    render(<GameCategoryTrends trendsByGranularity={trendsOf(streams)} {...JA} />);
    for (const category of ['game', 'singing_stream', 'cover', 'chatting', 'asmr'] as const) {
      const band = screen.getByTestId(`trends-band-${category}`);
      expect(band).toHaveAttribute('fill', CATEGORY_COLORS[category]);
      expect(band).toHaveAttribute('fill-opacity', '0.82');
    }
    expect(screen.queryByTestId('trends-band-rest')).toBeNull();
    expect(screen.queryByTestId('trends-outline')).toBeNull();
    expect(screen.queryByTestId(/^trends-separator-/)).toBeNull();
    expect(legend()).toEqual(['Shorts', 'ASMR', '雑談', '歌ってみた', '歌枠', 'ゲーム']);
  });

  it('is in English too', () => {
    render(<GameCategoryTrends trendsByGranularity={trendsOf(streams)} {...EN} />);
    expect(legend()).toEqual(['Shorts', 'ASMR', 'Chatting', 'Cover', 'Singing', 'Game']);
    expect(screen.getByRole('img')).toHaveAccessibleName(
      'Streams by category from January 2024 to March 2024. Time period: Month. Highest: March 2024, with 3 streams.',
    );
  });
});

describe('<GameCategoryTrends />, in groups', () => {
  it('uses the approved colours, with the legend and table in the order of the bands', () => {
    showGroups();
    const order = ['game', 'chatting', 'singing_stream', 'shorts', 'rest'] as const;
    const bands = screen.getAllByTestId(/^trends-band-/);
    expect(bands.map((band) => band.getAttribute('fill'))).toEqual(
      order.map((group) => CATEGORY_GROUP_COLORS[group]),
    );
    for (const band of bands) expect(band).not.toHaveAttribute('fill-opacity');

    const names = [
      'そのほか（歌ってみた、オリジナル曲、踊ってみた、3D、ASMR、その他）',
      'Shorts',
      '歌枠',
      '雑談',
      'ゲーム',
    ];
    expect(legend()).toEqual(names);
    const rows = within(screen.getByRole('table')).getAllByRole('row').slice(1);
    expect(rows.map((row) => row.querySelector('th')?.textContent)).toEqual(names);
    expect(rows[0]).toHaveTextContent('2配信2時間');
    expect(rows[4]).toHaveTextContent('2配信2時間');
  });

  it('draws the outline over the separators', () => {
    showGroups();
    const outline = screen.getByTestId('trends-outline');
    const separator = screen.getByTestId('trends-separator-rest');
    expect(outline).toHaveAttribute('stroke', GROUP_OUTLINE);
    expect(separator).toHaveAttribute('stroke', GROUP_SEPARATOR);
    expect(
      separator.compareDocumentPosition(outline) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('names only groups that this chart shows', async () => {
    const user = userEvent.setup();
    showGroups();
    expect(legend()).toContain('Shorts');
    // The Short's length is unknown, so it has no band here.
    await user.click(screen.getByTestId('trends-metric-minutes'));
    expect(legend()).not.toContain('Shorts');
    expect(screen.queryByTestId('trends-band-shorts')).toBeNull();
  });

  it('has no outline, and no entry for the other categories, without them', () => {
    showGroups(streams.slice(0, 4));
    expect(screen.queryByTestId('trends-outline')).toBeNull();
    expect(legend()).toEqual(['歌枠', '雑談', 'ゲーム']);
    expect(screen.getByRole('table')).not.toHaveTextContent('そのほか');
  });

  it('has names for every category in both languages', () => {
    for (const { labels } of [JA, EN]) {
      for (const category of [...Object.keys(CATEGORY_COLORS), 'rest']) {
        expect(labels.categories[category as 'rest']).toBeTruthy();
      }
    }
  });
});

describe('the buttons', () => {
  it('mark the selected choice with a check as well as a colour', async () => {
    const user = userEvent.setup();
    showGroups();
    const checked = () =>
      screen
        .getAllByRole('button')
        .filter((button) => button.querySelector('svg'))
        .map((button) => [button.textContent, button.getAttribute('aria-pressed')]);
    expect(checked()).toEqual([
      ['月', 'true'],
      ['配信数', 'true'],
    ]);
    await user.click(screen.getByRole('button', { name: '週' }));
    await user.click(screen.getByRole('button', { name: '配信時間' }));
    expect(checked()).toEqual([
      ['週', 'true'],
      ['配信時間', 'true'],
    ]);
    expect(screen.getAllByRole('button', { pressed: true })).toHaveLength(2);
    expect(screen.getByTestId('trends-axis-unit')).toHaveTextContent('時間');
  });
});

describe('the numbers beside the chart', () => {
  it('are whole and unshortened up to 99,999', async () => {
    const user = userEvent.setup();
    const year = (value: number, start: string): CategoryTrendBucket<'game'> => ({
      key: start.slice(0, 4),
      start,
      total: value,
      totalMinutes: value * 60,
      counts: { game: value },
      minutes: { game: value * 60 },
    });
    const trends: CategoryTrends<'game'> = {
      granularity: 'year',
      categories: ['game'],
      buckets: [year(10, '2024-01-01T00:00:00.000Z'), year(16_905, '2025-01-01T00:00:00.000Z')],
      maxTotalStreams: 16_905,
      maxTotalMinutes: 16_905 * 60,
    };
    render(
      <GameCategoryTrends
        grouped
        initialGranularity="year"
        trendsByGranularity={{ week: trends, month: trends, year: trends }}
        {...JA}
      />,
    );
    const plot = screen.getByTestId('trends-plot');
    expect(plot).toHaveTextContent(/^16,90512,6798,4534,2260/);
    await user.click(screen.getByTestId('trends-metric-minutes'));
    expect(plot).toHaveTextContent(/^16,90512,679/);
  });
});

describe('one point’s numbers', () => {
  const slider = () => screen.getByRole('slider', { name: 'グラフの時点' });
  const details = () => screen.queryByTestId('trends-tooltip');

  it('can be read with the keyboard and a screen reader', async () => {
    const user = userEvent.setup();
    showGroups();
    expect(slider()).toHaveAttribute('max', '2');
    expect(slider()).toHaveAttribute(
      'aria-valuetext',
      '2024年3月、合計3配信。そのほか 2配信、Shorts 1配信',
    );
    expect(details()).toBeNull();

    act(() => slider().focus());
    expect(details()).toHaveTextContent('2024年3月');
    // jsdom doesn't move a range with the arrow keys. A story does, in a real browser.
    fireEvent.change(slider(), { target: { value: '1' } });
    expect(slider()).toHaveAttribute(
      'aria-valuetext',
      '2024年2月、合計2配信。雑談 1配信、ゲーム 1配信',
    );
    expect(details()).toHaveTextContent('2024年2月雑談1配信ゲーム1配信合計2配信');

    await user.keyboard('{Escape}');
    expect(details()).toBeNull();
    fireEvent.change(slider(), { target: { value: '0' } });
    expect(details()).toHaveTextContent('2024年1月');
    act(() => slider().blur());
    expect(details()).toBeNull();
  });

  it('is in English, with lengths of time', async () => {
    const user = userEvent.setup();
    showGroups(streams, EN);
    await user.click(screen.getByTestId('trends-metric-minutes'));
    const point = screen.getByRole('slider', { name: 'Point on the chart' });
    fireEvent.change(point, { target: { value: '1' } });
    expect(point).toHaveAttribute(
      'aria-valuetext',
      'February 2024: 2h 16m in total. Chatting 1h 16m, Game 1h',
    );
  });

  it('starts from the newest point again when the period changes', async () => {
    const user = userEvent.setup();
    showGroups();
    fireEvent.change(slider(), { target: { value: '0' } });
    await user.click(screen.getByTestId('trends-granularity-week'));
    expect(slider()).toHaveValue(slider().getAttribute('max'));
    expect(slider().getAttribute('aria-valuetext')).toContain('2024年3月11日からの週');
    expect(details()).toBeNull();
  });

  const overlay = () => {
    const element = screen.getByTestId('trends-overlay');
    vi.spyOn(element, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 200, 100));
    return element;
  };
  /** jsdom has no `PointerEvent` with a type or a place. */
  const point = (element: HTMLElement, type: string, pointerType: string, clientX = 0) => {
    const event = new MouseEvent(type, { bubbles: true, clientX, relatedTarget: document.body });
    Object.defineProperty(event, 'pointerType', { value: pointerType });
    fireEvent(element, event);
  };

  it('follows a mouse, hides when it leaves, and stays after a click', () => {
    showGroups();
    const chart = overlay();
    point(chart, 'pointermove', 'mouse', 5);
    expect(details()).toHaveTextContent('2024年1月');
    point(chart, 'pointermove', 'mouse', 120);
    expect(details()).toHaveTextContent('2024年2月');
    point(chart, 'pointerout', 'mouse');
    expect(details()).toBeNull();

    point(chart, 'pointermove', 'mouse', 5);
    fireEvent.click(chart);
    expect(slider()).toHaveFocus();
    point(chart, 'pointerout', 'mouse');
    expect(details()).toHaveTextContent('2024年1月');
  });

  it('stays after a tap or a drag, until something else is chosen', () => {
    showGroups();
    const chart = overlay();
    point(chart, 'pointerdown', 'touch', 190);
    point(chart, 'pointermove', 'touch', 100);
    point(chart, 'pointerup', 'touch', 100);
    point(chart, 'pointerout', 'touch');
    expect(details()).toHaveTextContent('2024年2月');
    expect(slider()).toHaveFocus();
    act(() => slider().blur());
    expect(details()).toBeNull();
  });

  it('hides when a touch turns into scrolling the page', () => {
    showGroups();
    const chart = overlay();
    point(chart, 'pointerdown', 'touch', 100);
    expect(details()).toBeInTheDocument();
    point(chart, 'pointercancel', 'touch');
    expect(details()).toBeNull();
  });
});

describe('without enough data', () => {
  it.each([
    [JA, '表示できる配信がありません。', 'グラフにするには、2か月分以上のデータが必要です。'],
    [EN, 'There are no streams to show.', 'The chart needs data from at least two months.'],
  ])('says so, without a chart, legend or slider', (language, none, short) => {
    const { unmount } = showGroups([], language);
    expect(screen.getByTestId('trends-empty')).toHaveTextContent(none);
    expect(screen.queryByRole('table')).toBeNull();
    unmount();

    showGroups(streams.slice(0, 1), language);
    expect(screen.getByTestId('trends-empty')).toHaveTextContent(short);
    expect(screen.queryByRole('img')).toBeNull();
    expect(screen.queryByRole('slider')).toBeNull();
    expect(screen.queryByTestId('trends-legend')).toBeNull();
    expect(screen.getByRole('table')).toBeInTheDocument();
  });

  it('says when there are streams but no known lengths', async () => {
    const user = userEvent.setup();
    showGroups(streams.map((stream) => ({ ...stream, durationMin: 0 })));
    await user.click(screen.getByTestId('trends-metric-minutes'));
    expect(screen.getByTestId('trends-empty')).toHaveTextContent('配信時間のデータがありません。');
  });
});

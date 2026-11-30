import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Activity } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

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
  const show = (max: number, language: typeof JA | typeof EN = JA) => {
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
      buckets: [year(1, '2024-01-01T00:00:00.000Z'), year(max, '2025-01-01T00:00:00.000Z')],
      maxTotalStreams: max,
      maxTotalMinutes: max * 60,
    };
    return render(
      <GameCategoryTrends
        grouped
        initialGranularity="year"
        trendsByGranularity={{ week: trends, month: trends, year: trends }}
        {...language}
      />,
    );
  };
  const ticks = () =>
    screen.getAllByTestId('trends-tick').map((tick) => [tick.textContent, tick.style.top]);

  it.each([
    [1, ['1', '0']],
    [10, ['10', '5', '0']],
    [16_905, ['20,000', '15,000', '10,000', '5,000', '0']],
    [75_000, ['80,000', '60,000', '40,000', '20,000', '0']],
    [90_000, ['10万', '7.5万', '5万', '2.5万', '0']],
  ])('are short, round numbers of streams, up to %d', (max, expected) => {
    show(max);
    expect(ticks().map(([text]) => text)).toEqual(expected);
  });

  it('are shortened in English too', () => {
    show(420_000, EN);
    expect(ticks().map(([text]) => text)).toEqual(['600K', '400K', '200K', '0']);
  });

  it('match their lines, even for a few minutes', async () => {
    const user = userEvent.setup();
    show(0.05);
    await user.click(screen.getByTestId('trends-metric-minutes'));
    expect(ticks()).toEqual([
      ['0.06', '0%'],
      ['0.04', '33.33%'],
      ['0.02', '66.67%'],
      ['0', '100%'],
    ]);
  });

  it('have a fraction where a line needs one', async () => {
    const user = userEvent.setup();
    show(10);
    await user.click(screen.getByTestId('trends-metric-minutes'));
    expect(ticks().map(([text]) => text)).toEqual(['10', '7.5', '5', '2.5', '0']);
  });
});

describe('streams of unknown length', () => {
  const months = (...minutes: number[]) =>
    minutes.map((length, index) =>
      make(`m${index}`, `2026-0${index + 1}-10T00:00:00Z`, ['game'], length),
    );
  const timeCell = () =>
    within(screen.getByRole('table')).getAllByRole('row')[1].querySelectorAll('td')[1];
  const spoken = (element: Element) =>
    [...element.childNodes]
      .filter((node) => !(node instanceof Element && node.getAttribute('aria-hidden')))
      .map((node) => node.textContent)
      .join('');

  it.each([
    ['groups', true, JA, '時間不明'],
    ['groups', true, EN, 'unknown time'],
    ['ten categories', false, JA, '時間不明'],
    ['ten categories', false, EN, 'unknown time'],
  ] as const)('never show as 0 in the table, in %s', (_name, grouped, language, unknown) => {
    const input = months(0, 0, 0);
    render(
      <GameCategoryTrends
        grouped={grouped}
        trendsByGranularity={grouped ? groupsOf(input) : trendsOf(input)}
        {...language}
      />,
    );
    expect(timeCell().textContent).toBe(`—${unknown}`);
    expect(spoken(timeCell())).toBe(unknown);
  });

  it.each([
    ['groups', true],
    ['ten categories', false],
  ])('leave a gap, and are never 0, in %s', async (_name, grouped) => {
    const user = userEvent.setup();
    const input = months(60, 0, 120);
    render(
      <GameCategoryTrends
        grouped={grouped}
        trendsByGranularity={grouped ? groupsOf(input) : trendsOf(input)}
        {...JA}
      />,
    );
    expect(screen.queryByTestId('trends-time-note')).toBeNull();
    await user.click(screen.getByTestId('trends-metric-minutes'));
    expect(screen.getByTestId('trends-time-note')).toHaveTextContent(
      '長さのわからない配信は、配信時間に含めていません。長さがすべて不明な期間は、グラフを空けています。',
    );
    expect(screen.getByTestId('trends-band-game').getAttribute('d')?.match(/M/g)).toHaveLength(2);

    const slider = screen.getByRole('slider');
    fireEvent.change(slider, { target: { value: '1' } });
    expect(slider).toHaveAttribute('aria-valuetext', '2026年2月、合計時間不明。ゲーム 時間不明');
    expect(screen.getByTestId('trends-tooltip')).toHaveTextContent('2026年2月ゲーム—合計—');
    expect(screen.getByRole('img').getAttribute('aria-label')).toContain('2026年3月の2時間');
    expect(timeCell()).toHaveTextContent('3時間');
    // The number of streams is known.
    await user.click(screen.getByTestId('trends-metric-streams'));
    expect(slider).toHaveAttribute('aria-valuetext', '2026年2月、合計1配信。ゲーム 1配信');
  });

  it('show as unknown for one category, beside another with a known time', async () => {
    const user = userEvent.setup();
    showGroups([...streams, make('h', '2024-03-13T00:00:00Z', ['chatting'])], EN);
    await user.click(screen.getByTestId('trends-metric-minutes'));
    const slider = screen.getByRole('slider');
    act(() => slider.focus());
    expect(slider).toHaveAttribute(
      'aria-valuetext',
      'March 2024: 3h in total. Everything else 2h, Shorts unknown time, Chatting 1h',
    );
    expect(screen.getByTestId('trends-tooltip')).toHaveTextContent('Shorts—Chatting1hTotal3h');
    // Every month has a known time, so there's no gap.
    expect(screen.getByTestId('trends-time-note')).toHaveTextContent(
      /^Streams of unknown length aren’t included in the airtime\. A category marked “—” has no height on the chart, but its time is unknown, not 0\.$/,
    );
  });

  it('are only in a short note when every category has a known time', async () => {
    const user = userEvent.setup();
    showGroups(streams.slice(0, 5));
    await user.click(screen.getByTestId('trends-metric-minutes'));
    expect(screen.getByTestId('trends-time-note')).toHaveTextContent(
      /^長さのわからない配信は、配信時間に含めていません。$/,
    );
  });

  it.each([
    [
      JA,
      '2024年1月から2024年2月までの分類ごとの合計。配信時間は、長さのわかる配信だけの合計です。',
    ],
    [
      EN,
      'Totals by category from January 2024 to February 2024. Airtime only counts streams of known length.',
    ],
  ])('are never hidden in a total: the table says so for both metrics', async (language, text) => {
    const user = userEvent.setup();
    // Two streams in one month, and only one has a known length.
    showGroups([streams[0], make('u', '2024-01-05T00:00:00Z', ['game'], 0), streams[2]], language);
    const caption = () => within(screen.getByRole('table')).getByText(text);
    expect(caption().tagName).toBe('CAPTION');
    expect(timeCell()).toHaveTextContent(language === JA ? '2時間' : '2h');
    await user.click(screen.getByTestId('trends-metric-minutes'));
    expect(caption()).toBeInTheDocument();
  });

  it('are explained by the chart and the slider while they show airtime', async () => {
    const user = userEvent.setup();
    showGroups();
    const both = () => [screen.getByRole('img'), screen.getByRole('slider')];
    for (const element of both()) expect(element).not.toHaveAttribute('aria-describedby');
    await user.click(screen.getByTestId('trends-metric-minutes'));
    for (const element of both()) {
      expect(element).toHaveAccessibleDescription(
        screen.getByTestId('trends-time-note').textContent ?? '',
      );
    }
    await user.click(screen.getByTestId('trends-metric-streams'));
    for (const element of both()) expect(element).not.toHaveAttribute('aria-describedby');
  });

  it('keep a real 0 for a month without streams', async () => {
    const user = userEvent.setup();
    const trends = groupsOf(months(60, 0, 120));
    const none = { game: 0, chatting: 0, singing_stream: 0, shorts: 0, rest: 0 };
    trends.month.buckets[1] = { ...trends.month.buckets[1], total: 0, counts: none };
    render(<GameCategoryTrends grouped trendsByGranularity={trends} {...JA} />);
    await user.click(screen.getByTestId('trends-metric-minutes'));
    const slider = screen.getByRole('slider');
    fireEvent.change(slider, { target: { value: '1' } });
    expect(slider.getAttribute('aria-valuetext')).toContain('2026年2月、合計0分。');
    expect(screen.getByTestId('trends-tooltip')).toHaveTextContent('合計0分');
    expect(screen.getByTestId('trends-band-game').getAttribute('d')?.match(/M/g)).toHaveLength(1);
  });
});

describe('one point’s numbers', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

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
    // jsdom doesn't move a range with the arrow keys. `tags-overview.spec.ts` does.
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
  /** jsdom has no `PointerEvent` with a type or a place. `buttons` is 0 without a press. */
  const point = (
    element: HTMLElement,
    type: string,
    pointerType: string,
    clientX = 0,
    more: Partial<PointerEvent> = {},
  ) => {
    const event = new MouseEvent(type, { bubbles: true, clientX, relatedTarget: document.body });
    const fields = {
      pointerId: 1,
      pointerType,
      isPrimary: true,
      width: 20,
      height: 20,
      pressure: 0.5,
      ...more,
    };
    for (const [name, value] of Object.entries(fields)) {
      Object.defineProperty(event, name, { value });
    }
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

    // A real click has a press and a `detail`, unlike a screen reader's.
    point(chart, 'pointermove', 'mouse', 5);
    point(chart, 'pointerdown', 'mouse', 5, { buttons: 1 });
    point(chart, 'pointerup', 'mouse', 5);
    expect(slider()).not.toHaveFocus();
    fireEvent.click(chart, { clientX: 5, detail: 1 });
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

  it('stays after a touch ends, even if the slider can’t be focused', () => {
    showGroups();
    const chart = overlay();
    vi.spyOn(slider(), 'focus').mockImplementation(() => {});
    point(chart, 'pointerdown', 'touch', 100);
    point(chart, 'pointerup', 'touch', 100);
    point(chart, 'pointerout', 'touch');
    expect(details()).toHaveTextContent('2024年2月');
  });

  it('goes back to what it was when a touch turns into scrolling the page', () => {
    showGroups();
    const chart = overlay();
    // Nothing was open.
    point(chart, 'pointerdown', 'touch', 100);
    expect(details()).toHaveTextContent('2024年2月');
    point(chart, 'pointermove', 'touch', 5);
    point(chart, 'pointercancel', 'touch');
    expect(details()).toBeNull();
    expect(slider()).toHaveValue('2');

    // Details were open at another point.
    point(chart, 'pointerdown', 'touch', 100);
    point(chart, 'pointerup', 'touch', 100);
    point(chart, 'pointerdown', 'touch', 5);
    expect(details()).toHaveTextContent('2024年1月');
    point(chart, 'pointercancel', 'touch');
    expect(details()).toHaveTextContent('2024年2月');
    expect(slider()).toHaveFocus();
  });

  it('ignores a second finger, and the first one once there are two', () => {
    showGroups();
    const chart = overlay();
    const second = { isPrimary: false, pointerId: 2 };
    point(chart, 'pointerdown', 'touch', 100);
    point(chart, 'pointerdown', 'touch', 5, second);
    expect(slider()).toHaveValue('2');
    expect(details()).toBeNull();
    point(chart, 'pointermove', 'touch', 5, second);
    point(chart, 'pointermove', 'touch', 5);
    point(chart, 'pointerup', 'touch', 5, second);
    point(chart, 'pointerup', 'touch', 5);
    expect(slider()).toHaveValue('2');
    expect(slider()).not.toHaveFocus();
  });

  it('ignores a second finger that only moves or lifts', () => {
    showGroups();
    const chart = overlay();
    const second = { isPrimary: false, pointerId: 2 };
    point(chart, 'pointerdown', 'touch', 100);
    point(chart, 'pointermove', 'touch', 5, second);
    point(chart, 'pointerup', 'touch', 5, second);
    point(chart, 'pointercancel', 'touch', 5, second);
    expect(slider()).toHaveValue('1');
    expect(slider()).not.toHaveFocus();
    point(chart, 'pointermove', 'touch', 5);
    expect(slider()).toHaveValue('0');
  });

  /** The rest of a press: a move, its end and what follows it. */
  const finish = (chart: HTMLElement, type: string, end: 'pointerup' | 'pointercancel') => {
    point(chart, 'pointermove', type, 5, { buttons: 1 });
    point(chart, end, type, 5);
    if (end === 'pointerup') fireEvent.click(chart, { clientX: 5, detail: 1 });
    point(chart, 'pointerout', type);
  };
  const tap = (chart: HTMLElement, x: number, type = 'touch') => {
    point(chart, 'pointerdown', type, x, { buttons: 1 });
    point(chart, 'pointerup', type, x);
    fireEvent.click(chart, { clientX: x, detail: 1 });
    point(chart, 'pointerout', type);
  };
  const PRESSES = [
    ['touch', 'pointerup'],
    ['touch', 'pointercancel'],
    ['pen', 'pointerup'],
    ['pen', 'pointercancel'],
    ['mouse', 'pointerup'],
  ] as const;

  it.each(PRESSES)('stays closed after a %s, Escape and then %s', (type, end) => {
    showGroups();
    const chart = overlay();
    tap(chart, 100);
    expect(details()).toHaveTextContent('2024年2月');
    act(() => slider().blur());
    // Nothing was open before the press, and the slider doesn't have focus.
    point(chart, 'pointerdown', type, 190, { buttons: 1 });
    expect(details()).toHaveTextContent('2024年3月');
    fireEvent.keyDown(document.body, { key: 'Escape' });
    finish(chart, type, end);
    expect(details()).toBeNull();
    expect(slider()).toHaveValue('2');
    expect(slider()).not.toHaveFocus();

    // The next press works.
    tap(chart, 100, type);
    expect(details()).toHaveTextContent('2024年2月');
  });

  it.each(PRESSES)('stays closed if it was open before a %s, Escape and %s', (type, end) => {
    showGroups();
    const chart = overlay();
    tap(chart, 100);
    point(chart, 'pointerdown', type, 190, { buttons: 1 });
    fireEvent.keyDown(slider(), { key: 'Escape' });
    finish(chart, type, end);
    expect(details()).toBeNull();
    expect(slider()).toHaveValue('2');
  });

  it.each(['mouse', 'pen'])('follows a %s that hovers again after an interrupted press', (type) => {
    showGroups();
    const chart = overlay();
    point(chart, 'pointerdown', type, 190, { buttons: 1 });
    fireEvent.keyDown(document.body, { key: 'Escape' });
    point(chart, 'pointerup', type, 190);
    point(chart, 'pointermove', type, 5);
    expect(details()).toHaveTextContent('2024年1月');
  });

  it('stays closed when Escape comes between the release and its click', () => {
    showGroups();
    const chart = overlay();
    vi.spyOn(slider(), 'focus').mockImplementationOnce(() => {});
    point(chart, 'pointerdown', 'touch', 100);
    point(chart, 'pointerup', 'touch', 100);
    fireEvent.keyDown(document.body, { key: 'Escape' });
    fireEvent.click(chart, { detail: 1 });
    expect(details()).toBeNull();
    expect(slider()).not.toHaveFocus();
    // A screen reader's click doesn't belong to that press.
    fireEvent.click(chart, { detail: 0 });
    expect(slider()).toHaveFocus();
  });

  it.each(PRESSES)('keeps the new period’s point when a %s ends later with %s', (type, end) => {
    showGroups();
    const chart = overlay();
    tap(chart, 5);
    point(chart, 'pointerdown', type, 100, { buttons: 1 });
    fireEvent.click(screen.getByTestId('trends-granularity-week'));
    finish(chart, type, end);
    expect(slider()).toHaveValue(slider().getAttribute('max'));
    expect(details()).toBeNull();
  });

  it.each(
    PRESSES,
  )('isn’t reopened or moved when a %s ends after a new metric, with %s', (type, end) => {
    showGroups();
    const chart = overlay();
    point(chart, 'pointerdown', type, 100, { buttons: 1 });
    fireEvent.click(screen.getByTestId('trends-metric-minutes'));
    finish(chart, type, end);
    expect(slider()).toHaveValue('1');
    expect(details()).toBeNull();
    expect(slider()).not.toHaveFocus();
  });

  it.each(PRESSES)('isn’t moved when a %s ends after new data, with %s', (type, end) => {
    const { rerender } = showGroups();
    const chart = overlay();
    point(chart, 'pointerdown', type, 100, { buttons: 1 });
    rerender(
      <GameCategoryTrends
        grouped
        trendsByGranularity={groupsOf([...streams, make('n', '2024-04-01T00:00:00Z', ['game'])])}
        {...JA}
      />,
    );
    finish(chart, type, end);
    expect(slider()).toHaveValue('1');
    expect(details()).toBeNull();
    expect(slider()).not.toHaveFocus();
  });

  it.each(PRESSES)('keeps the keyboard’s point when a %s ends later with %s', (type, end) => {
    showGroups();
    const chart = overlay();
    act(() => slider().focus());
    point(chart, 'pointerdown', type, 190, { buttons: 1 });
    fireEvent.change(slider(), { target: { value: '1' } });
    finish(chart, type, end);
    expect(slider()).toHaveValue('1');
    expect(details()).toHaveTextContent('2024年2月');
  });

  it.each(PRESSES)('stays closed when focus moves on before a %s ends with %s', (type, end) => {
    showGroups();
    const chart = overlay();
    act(() => slider().focus());
    point(chart, 'pointerdown', type, 100, { buttons: 1 });
    act(() => screen.getByTestId('trends-metric-streams').focus());
    finish(chart, type, end);
    expect(details()).toBeNull();
    expect(slider()).toHaveValue('1');
    expect(screen.getByTestId('trends-metric-streams')).toHaveFocus();
  });

  it('stays open when the slider gets focus before a touch is cancelled', () => {
    showGroups();
    const chart = overlay();
    point(chart, 'pointerdown', 'touch', 100);
    act(() => slider().focus());
    finish(chart, 'touch', 'pointercancel');
    expect(slider()).toHaveValue('1');
    expect(details()).toHaveTextContent('2024年2月');
  });

  it.each([0, 1, 2])('leaves what else a press does to the browser, with button %d', (button) => {
    showGroups();
    // Such as clearing selected text (any button) or scrolling (the middle one).
    expect(fireEvent.mouseDown(overlay(), { button })).toBe(true);
  });

  it.each(['pen', 'mouse'])('isn’t interrupted when a %s press takes its focus away', (type) => {
    showGroups();
    const chart = overlay();
    tap(chart, 5);
    point(chart, 'pointerdown', type, 100, { buttons: 1 });
    act(() => slider().blur());
    expect(details()).toHaveTextContent('2024年2月');
    point(chart, 'pointermove', type, 190, { buttons: 1 });
    point(chart, 'pointerup', type, 190);
    fireEvent.click(chart, { detail: 1 });
    point(chart, 'pointerout', type);
    expect(details()).toHaveTextContent('2024年3月');
    expect(slider()).toHaveFocus();
  });

  it.each(PRESSES)('leaves focus where it moved after a %s press took it, with %s', (type, end) => {
    showGroups();
    const chart = overlay();
    tap(chart, 5);
    point(chart, 'pointerdown', type, 100, { buttons: 1 });
    act(() => slider().blur());
    const button = screen.getByTestId('trends-metric-streams');
    act(() => button.focus());
    finish(chart, type, end);
    expect(button).toHaveFocus();
    expect(details()).toBeNull();
    expect(slider()).toHaveValue('1');
  });

  it('ends a press when focus moves on, even if something else stops the event', () => {
    showGroups();
    const chart = overlay();
    point(chart, 'pointerdown', 'touch', 100);
    const stop = vi.fn((event: Event) => event.stopPropagation());
    document.body.addEventListener('focusin', stop);
    act(() => screen.getByTestId('trends-metric-streams').focus());
    document.body.removeEventListener('focusin', stop);
    expect(stop).toHaveBeenCalled();
    expect(details()).toBeNull();
    finish(chart, 'touch', 'pointerup');
    expect(details()).toBeNull();
  });

  it('opens again when focus comes back to the slider with the window', () => {
    showGroups();
    tap(overlay(), 100);
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(details()).toBeNull();
    // The slider stays the active element in a window without focus.
    fireEvent.blur(slider());
    fireEvent.blur(window);
    expect(details()).toBeNull();
    fireEvent.focus(window);
    fireEvent.focus(slider());
    expect(details()).toHaveTextContent('2024年2月');
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(details()).toBeNull();
  });

  it('gets its focus back when the press that took it is cancelled', () => {
    showGroups();
    const chart = overlay();
    tap(chart, 5);
    point(chart, 'pointerdown', 'pen', 100, { buttons: 1 });
    act(() => slider().blur());
    point(chart, 'pointercancel', 'pen');
    point(chart, 'pointerout', 'pen');
    expect(details()).toHaveTextContent('2024年1月');
    expect(slider()).toHaveFocus();
  });

  /** The active element stays the same, and gets a blur before the window does. */
  const blurWindow = () => {
    vi.spyOn(document, 'hasFocus').mockReturnValue(false);
    if (document.activeElement !== document.body) fireEvent.blur(document.activeElement as Element);
    fireEvent(window, new FocusEvent('blur'));
  };
  const FOCUSED = ['nothing', 'another element', 'the slider'] as const;
  const focusOn = (focused: (typeof FOCUSED)[number]) => {
    if (focused === 'another element') {
      act(() => screen.getByTestId('trends-metric-streams').focus());
    }
    if (focused === 'the slider') act(() => slider().focus());
  };

  describe.each(FOCUSED)('when the window loses focus, with focus on %s', (focused) => {
    it.each(PRESSES)('ends a %s press, whatever comes later, with %s', (type, end) => {
      showGroups();
      const chart = overlay();
      tap(chart, 5);
      act(() => slider().blur());
      focusOn(focused);
      const active = document.activeElement;
      point(chart, 'pointerdown', type, 100, { buttons: 1 });
      expect(details()).toHaveTextContent('2024年2月');
      blurWindow();
      expect(details()).toBeNull();
      finish(chart, type, end);
      expect(slider()).toHaveValue('1');
      expect(details()).toBeNull();
      expect(active).toHaveFocus();

      // The next press works.
      vi.restoreAllMocks();
      tap(overlay(), 190, type);
      expect(details()).toHaveTextContent('2024年3月');
    });

    it.each(['mouse', 'pen'])('ends a %s press that left the chart', (type) => {
      showGroups();
      const chart = overlay();
      focusOn(focused);
      point(chart, 'pointerdown', type, 100, { buttons: 1 });
      act(() => (document.activeElement as HTMLElement).blur());
      point(chart, 'pointerout', type);
      expect(details()).toBeNull();
      blurWindow();
      finish(chart, type, 'pointercancel');
      expect(slider()).toHaveValue('1');
      expect(details()).toBeNull();
    });
  });

  it.each(['mouse', 'touch'])('forgets a %s release when the window loses focus', (type) => {
    showGroups();
    const chart = overlay();
    point(chart, 'pointerdown', type, 100, { buttons: 1 });
    point(chart, 'pointerup', type, 100);
    act(() => slider().blur());
    blurWindow();
    fireEvent.click(chart, { detail: 1 });
    expect(details()).toBeNull();
    expect(slider()).not.toHaveFocus();
  });

  it('stays open when an element loses focus, but the window doesn’t', () => {
    showGroups();
    focusOn('another element');
    point(overlay(), 'pointerdown', 'touch', 100);
    fireEvent.blur(screen.getByTestId('trends-metric-streams'));
    expect(details()).toHaveTextContent('2024年2月');
  });

  it('closes when a mouse leaves a window without focus, although the slider is active', () => {
    showGroups();
    const chart = overlay();
    tap(chart, 5);
    blurWindow();
    point(chart, 'pointermove', 'mouse', 100);
    expect(details()).toHaveTextContent('2024年2月');
    point(chart, 'pointerout', 'mouse');
    expect(slider()).toHaveFocus();
    expect(details()).toBeNull();
  });

  it.each([
    ['mouse', 'pointerup'],
    ['mouse', 'pointercancel'],
    ['pen', 'pointerup'],
    ['pen', 'pointercancel'],
  ] as const)('ends a %s press with Escape after it left the chart, with %s', (type, end) => {
    showGroups();
    const chart = overlay();
    point(chart, 'pointerdown', type, 100, { buttons: 1 });
    point(chart, 'pointerout', type);
    expect(details()).toBeNull();
    fireEvent.keyDown(document.body, { key: 'Escape' });
    // It comes back with the button down.
    finish(chart, type, end);
    expect(slider()).toHaveValue('1');
    expect(details()).toBeNull();
    expect(slider()).not.toHaveFocus();
  });

  it.each([
    'mouse',
    'pen',
    'touch',
  ])('leaves focus where it moved between a %s release and its click', (type) => {
    showGroups();
    const chart = overlay();
    point(chart, 'pointerdown', type, 100, { buttons: 1 });
    point(chart, 'pointerup', type, 100);
    const button = screen.getByTestId('trends-metric-streams');
    act(() => button.focus());
    point(chart, 'pointerout', type);
    fireEvent.click(chart, { detail: 1 });
    expect(button).toHaveFocus();
    expect(details()).toBeNull();
  });

  it.each([
    'mouse',
    'pen',
  ])('can’t undo a %s press that hovered outside after its release was lost', (type) => {
    showGroups();
    const chart = overlay();
    point(chart, 'pointerdown', type, 5, { buttons: 1 });
    point(chart, 'pointerout', type);
    point(document.body, 'pointermove', type, 300);
    point(document.body, 'pointercancel', type);
    expect(slider()).toHaveValue('0');
    expect(details()).toBeNull();
  });

  it('stays closed when the chart comes back after it had nothing to draw', () => {
    const unknown = groupsOf(streams.map((stream) => ({ ...stream, durationMin: 0 })));
    const known = groupsOf(streams);
    const chartOf = (trends: typeof known) => (
      <GameCategoryTrends grouped trendsByGranularity={trends} {...JA} />
    );
    const { rerender } = render(chartOf(unknown));
    const metric = (name: string) => fireEvent.click(screen.getByTestId(`trends-metric-${name}`));
    point(overlay(), 'pointermove', 'mouse', 100);
    metric('minutes');
    expect(slider).toThrow();
    metric('streams');
    expect(slider()).toHaveValue('1');
    expect(details()).toBeNull();

    metric('minutes');
    rerender(chartOf(known));
    point(overlay(), 'pointermove', 'mouse', 100);
    expect(details()).toHaveTextContent('2024年2月');
    rerender(chartOf(unknown));
    rerender(chartOf(known));
    expect(details()).toBeNull();
  });

  it('is closed when Next.js shows its page again', () => {
    // Next.js hides a page this way after leaving it, and keeps its state.
    const page = (mode: 'visible' | 'hidden') => (
      <Activity mode={mode}>
        <GameCategoryTrends grouped trendsByGranularity={groups} {...JA} />
      </Activity>
    );
    const groups = groupsOf(streams);
    const { rerender } = render(page('visible'));
    point(overlay(), 'pointermove', 'mouse', 100);
    expect(details()).toHaveTextContent('2024年2月');
    rerender(page('hidden'));
    rerender(page('visible'));
    expect(slider()).toHaveValue('1');
    expect(details()).toBeNull();
  });

  it('stays open after an interruption if the slider has focus', () => {
    showGroups();
    const chart = overlay();
    tap(chart, 5);
    point(chart, 'pointerdown', 'touch', 100);
    fireEvent.click(screen.getByTestId('trends-metric-minutes'));
    expect(details()).toHaveTextContent('2024年2月');
    expect(slider()).toHaveFocus();
  });

  /** Finger 1 is outside the chart and finger 2 is on it, so neither is a press on it. */
  const pinchFromOutside = (chart: HTMLElement) => {
    point(document.body, 'pointerdown', 'touch', 0, { pointerId: 8 });
    point(chart, 'pointerdown', 'touch', 5, { pointerId: 9, isPrimary: false });
  };

  it('keeps focus after a tap, although its mouse events come after its release', () => {
    showGroups();
    const chart = overlay();
    // The second time, the slider already has focus.
    for (const x of [5, 100]) {
      point(chart, 'pointerdown', 'touch', x);
      point(chart, 'pointerup', 'touch', x);
      point(chart, 'pointerout', 'touch');
      act(() => slider().blur());
      expect(details()).toBeNull();
      fireEvent.click(chart, { detail: 1 });
      expect(slider()).toHaveFocus();
    }
    // It's over, so it can't be cancelled.
    point(chart, 'pointercancel', 'touch');
    expect(details()).toHaveTextContent('2024年2月');
  });

  it('closes when the mouse leaves after a middle or right click', () => {
    showGroups();
    const chart = overlay();
    point(chart, 'pointerdown', 'mouse', 100, { buttons: 2 });
    point(chart, 'pointerup', 'mouse', 100);
    expect(slider()).not.toHaveFocus();
    point(chart, 'pointerout', 'mouse');
    expect(details()).toBeNull();
  });

  it('isn’t changed by a pinch from outside after a tap', () => {
    showGroups();
    const chart = overlay();
    // Focus moving to the slider would also end the press, so it has focus already.
    tap(chart, 5);
    tap(chart, 100);
    pinchFromOutside(chart);
    expect(slider()).toHaveValue('1');
    expect(details()).toHaveTextContent('2024年2月');
  });

  it('keeps the nearest point when a finger lifts outside the chart', () => {
    showGroups();
    const chart = overlay();
    point(chart, 'pointerdown', 'touch', 100);
    // A touch's events all go to where it started, so these do too.
    point(chart, 'pointermove', 'touch', 300);
    expect(details()).toHaveTextContent('2024年3月');
    point(chart, 'pointermove', 'touch', -150);
    point(chart, 'pointerup', 'touch', -150);
    point(chart, 'pointerout', 'touch', -150);
    expect(slider()).toHaveValue('0');
    expect(slider()).toHaveFocus();
    expect(details()).toHaveTextContent('2024年1月');
  });

  it.each(['mouse', 'pen'])('closes when a %s is released outside the chart', (type) => {
    showGroups();
    const chart = overlay();
    point(chart, 'pointermove', type, 5);
    point(chart, 'pointerdown', type, 5, { buttons: 1 });
    point(chart, 'pointermove', type, 100, { buttons: 1 });
    point(chart, 'pointerout', type);
    // Even if something else stops the event.
    const stop = (event: Event) => event.stopPropagation();
    document.body.addEventListener('pointerup', stop, true);
    point(document.body, 'pointerup', type);
    document.body.removeEventListener('pointerup', stop, true);
    expect(details()).toBeNull();
    expect(slider()).not.toHaveFocus();

    // Nothing is left of that press.
    point(chart, 'pointermove', type, 190, { buttons: 1 });
    pinchFromOutside(chart);
    expect(slider()).toHaveValue('1');
    expect(details()).toBeNull();
  });

  it.each(['mouse', 'pen', 'touch'])('goes back when a %s is cancelled outside', (type) => {
    showGroups();
    const chart = overlay();
    // Opened by hovering, so nothing would close them if they came back.
    if (type !== 'touch') point(chart, 'pointermove', type, 5);
    const before = slider().getAttribute('value');
    point(chart, 'pointerdown', type, 100, { buttons: 1 });
    point(chart, 'pointerout', type);
    point(document.body, 'pointercancel', type);
    expect(slider().getAttribute('value')).toBe(before);
    expect(details()).toBeNull();
  });

  it.each(['mouse', 'pen'])('follows a hovering %s whose release was lost, then closes', (type) => {
    showGroups();
    const chart = overlay();
    point(chart, 'pointerdown', type, 5, { buttons: 1 });
    point(chart, 'pointerout', type);
    point(chart, 'pointermove', type, 100);
    expect(details()).toHaveTextContent('2024年2月');
    // A press that is over can't be released or cancelled.
    point(chart, 'pointercancel', type);
    point(chart, 'pointerup', type);
    expect(slider()).toHaveValue('1');
    expect(slider()).not.toHaveFocus();
    point(chart, 'pointerout', type);
    expect(details()).toBeNull();
    pinchFromOutside(chart);
    expect(slider()).toHaveValue('1');
    expect(details()).toBeNull();
  });

  it.each([
    'mouse',
    'pen',
    'touch',
  ])('closes at the next press if a %s’s release is lost', (type) => {
    showGroups();
    const chart = overlay();
    point(chart, 'pointerdown', type, 100, { buttons: 1 });
    expect(details()).toHaveTextContent('2024年2月');
    pinchFromOutside(chart);
    expect(details()).toBeNull();
    expect(slider()).toHaveValue('1');
  });

  it('ignores a mouse that is dragged in from outside, as when selecting text', () => {
    showGroups();
    const chart = overlay();
    point(chart, 'pointermove', 'mouse', 100, { buttons: 1 });
    expect(details()).toBeNull();
    point(chart, 'pointermove', 'mouse', 100);
    expect(details()).toHaveTextContent('2024年2月');
  });

  it('stops listening to the window when it’s removed', () => {
    const add = vi.spyOn(window, 'addEventListener');
    const remove = vi.spyOn(window, 'removeEventListener');
    const ours = (spy: typeof add | typeof remove) =>
      spy.mock.calls
        .filter(([type]) => /^(pointer|focusin$|blur$|keydown$)/.test(type))
        .map(([type, listener, capture]) => ({ type, listener, capture }));
    const { unmount } = showGroups();
    expect(ours(add).map(({ type }) => type)).toEqual([
      'pointerdown',
      'pointermove',
      'pointerup',
      'pointercancel',
      'focusin',
      'blur',
      'keydown',
    ]);
    const added = ours(add);
    unmount();
    expect(ours(remove)).toEqual(added);
  });

  it('follows a pen that only hovers, and closes when it leaves', () => {
    showGroups();
    const chart = overlay();
    point(chart, 'pointermove', 'pen', 100);
    expect(details()).toHaveTextContent('2024年2月');
    point(chart, 'pointerout', 'pen');
    expect(details()).toBeNull();
  });

  it('stays after a pen hovers, taps and leaves', () => {
    showGroups();
    const chart = overlay();
    point(chart, 'pointermove', 'pen', 5);
    tap(chart, 100, 'pen');
    expect(details()).toHaveTextContent('2024年2月');
    // Hovering again, then leaving, doesn't close them either.
    point(chart, 'pointermove', 'pen', 100);
    point(chart, 'pointerout', 'pen');
    expect(details()).toHaveTextContent('2024年2月');
  });

  it('closes when a hovering pen’s press is cancelled', () => {
    showGroups();
    const chart = overlay();
    point(chart, 'pointermove', 'pen', 5);
    point(chart, 'pointerdown', 'pen', 100, { buttons: 1 });
    point(chart, 'pointercancel', 'pen');
    expect(details()).toBeNull();
    expect(slider()).toHaveValue('0');
  });

  it('closes with Escape while hovering, without moving focus', async () => {
    const user = userEvent.setup();
    showGroups();
    const button = screen.getByTestId('trends-metric-streams');
    act(() => button.focus());
    point(overlay(), 'pointermove', 'mouse', 100);
    expect(details()).toBeInTheDocument();
    await user.keyboard('a');
    expect(details()).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(details()).toBeNull();
    expect(button).toHaveFocus();
  });

  it('leaves Escape to others too, and closes even if they stop it', () => {
    showGroups();
    const chart = overlay();
    const other = vi.fn((event: Event) => event.stopPropagation());
    document.body.addEventListener('keydown', other);
    for (const open of [true, false]) {
      if (open) point(chart, 'pointermove', 'mouse', 100);
      // It's true if nothing prevented its default action.
      expect(fireEvent.keyDown(document.body, { key: 'Escape' })).toBe(true);
      expect(details()).toBeNull();
    }
    expect(other).toHaveBeenCalledTimes(2);
    document.body.removeEventListener('keydown', other);
  });

  it.each([
    ['without a size', 'touch', { width: 0, height: 0 }],
    ['as a mouse without pressure', 'mouse', { width: 1, height: 1, pressure: 0 }],
  ])('keeps its point when a screen reader presses the middle %s', (_name, type, more) => {
    showGroups();
    const chart = overlay();
    point(chart, 'pointerdown', type, 100, more);
    point(chart, 'pointerup', type, 100, more);
    fireEvent.click(chart, { clientX: 100, detail: 0 });
    expect(slider()).toHaveValue('2');
    expect(slider()).toHaveFocus();
    expect(details()).toHaveTextContent('2024年3月');
  });

  it('gets focus from a screen reader’s click after an interrupted press', () => {
    showGroups();
    const chart = overlay();
    point(chart, 'pointerdown', 'touch', 100);
    fireEvent.keyDown(document.body, { key: 'Escape' });
    point(chart, 'pointerup', 'touch', 100);
    point(chart, 'pointerdown', 'touch', 100, { pointerId: 2, width: 0, height: 0 });
    point(chart, 'pointerup', 'touch', 100, { pointerId: 2, width: 0, height: 0 });
    fireEvent.click(chart, { detail: 1 });
    expect(slider()).toHaveFocus();
    expect(slider()).toHaveValue('1');
  });

  it('still follows a real touch without a size on Android', () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (Android 16; Mobile)');
    showGroups();
    point(overlay(), 'pointerdown', 'touch', 100, { width: 0, height: 0 });
    expect(slider()).toHaveValue('1');
    vi.restoreAllMocks();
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

import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  type ActivityHeatmap as ActivityHeatmapData,
  buildActivityHeatmap,
} from '@/domain/heatmap';
import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';

import { ActivityHeatmap, moveInHeatmap } from './ActivityHeatmap';

const grid = (count: (weekday: number, hour: number) => number): ActivityHeatmapData => {
  const heatmap = buildActivityHeatmap([]);
  for (const cell of heatmap.cells) cell.streamCount = count(cell.weekday, cell.hour);
  heatmap.maxStreamCount = Math.max(...heatmap.cells.map((cell) => cell.streamCount));
  return heatmap;
};

const renderIt = (heatmap: ActivityHeatmapData, computedAt: string | null = null) =>
  render(
    <ActivityHeatmap
      heatmap={heatmap}
      computedAt={computedAt}
      labels={ja.activity.heatmap}
      locale="ja"
    />,
  );

/**
 * A PC hour row lines up with the squares (#450): the same outer columns as a weekday
 * row, the same 24-column grid and gap as the squares, and each label starting at its
 * hour's column.
 */
const expectUnderColumns = (hours: HTMLElement, expected: [hour: number, text: string][]) => {
  const squares = screen.getAllByTestId('heatmap-cell-0-0')[0].parentElement as HTMLElement;
  const weekdayRow = squares.parentElement as HTMLElement;
  const axisRow = hours.parentElement as HTMLElement;
  for (const name of ['grid', 'grid-cols-24', 'gap-[3px]']) {
    expect(squares).toHaveClass(name);
    expect(hours).toHaveClass(name);
  }
  expect(hours).not.toHaveClass('flex', 'justify-between');
  const outer = [...weekdayRow.classList].filter((name) => name.startsWith('grid-cols-'));
  expect(outer).toHaveLength(1);
  expect(axisRow).toHaveClass('grid', outer[0]);
  // The same space between the columns as a weekday row (gap-3).
  expect(weekdayRow).toHaveClass('gap-3');
  expect(axisRow.classList.contains('gap-3') || axisRow.classList.contains('gap-x-3')).toBe(true);
  // The middle of the three columns (on /en the other-clock axis has two rows of three).
  expect([...axisRow.children].indexOf(hours) % 3).toBe(1);
  const labels = [...hours.children].filter((label) => label.textContent !== '') as HTMLElement[];
  expect(
    labels.map((label) => [Number(label.style.gridColumnStart) - 1, label.textContent]),
  ).toEqual(expected);
};

describe('<ActivityHeatmap />', () => {
  it('says the busiest weekday and the hour that is busiest on every day', () => {
    renderIt(grid((weekday, hour) => (hour === 22 ? 10 + weekday : 1)));
    expect(screen.getByTestId('heatmap-headline')).toHaveTextContent(
      '配信がいちばん多いのは 日曜。時間はどの曜日も 22時台',
    );
  });

  it('names the busiest square when the days differ', () => {
    renderIt(grid((weekday, hour) => (weekday === 5 && hour === 13 ? 50 : hour === 22 ? 10 : 0)));
    expect(screen.getByTestId('heatmap-headline')).toHaveTextContent(
      'いちばん多いのは 土曜。いちばん多い時間は 土曜13時台',
    );
  });

  it('puts each weekday’s total on the right, in Japanese', () => {
    renderIt(grid((weekday) => (weekday === 0 ? 100 : 1)));
    expect(screen.getByTestId('heatmap-total-0')).toHaveTextContent('2,400本');
    expect(screen.queryByText(/Mon|Less|More|JST/)).not.toBeInTheDocument();
  });

  it('shows a square’s count when it is selected', () => {
    renderIt(grid((weekday, hour) => (weekday === 5 && hour === 22 ? 7 : 1)));
    fireEvent.click(screen.getAllByTestId('heatmap-cell-5-22')[0]);
    expect(screen.getByTestId('heatmap-readout')).toHaveTextContent('土曜 22時台・7本');
  });

  it('draws the grid twice: across on a PC, turned on a phone', () => {
    renderIt(grid(() => 1));
    expect(screen.getByTestId('heatmap-grid-pc').parentElement).toHaveClass('hidden', 'md:block');
    expect(screen.getByTestId('heatmap-grid-phone').parentElement).toHaveClass('md:hidden');
    expect(screen.getAllByTestId('heatmap-cell-0-0')).toHaveLength(2);
  });

  it('names every square with its count, in a grid with a row per weekday', () => {
    renderIt(grid((weekday, hour) => (weekday === 5 && hour === 21 ? 3 : 0)));
    const pc = screen.getByTestId('heatmap-grid-pc');
    expect(pc).toHaveAttribute('role', 'grid');
    expect(within(pc).getAllByRole('row')).toHaveLength(7);
    expect(within(pc).getAllByRole('rowheader')[5]).toHaveTextContent('土曜');
    expect(within(pc).getByRole('gridcell', { name: '土曜 21時台・3本' })).toBeInTheDocument();
    expect(within(pc).getByRole('gridcell', { name: '土曜 20時台・0本' })).toBeInTheDocument();
    expect(screen.getByTestId('heatmap-total-5')).toHaveTextContent('合計 3本');
  });

  it('is one tab stop, and the arrow keys move between squares showing the count (#419 review)', () => {
    renderIt(grid((weekday, hour) => (weekday === 5 && hour === 22 ? 7 : hour === 23 ? 2 : 1)));
    const pc = screen.getByTestId('heatmap-grid-pc');
    // Only the busiest square is in the tab order.
    const tabbable = within(pc)
      .getAllByRole('gridcell')
      .filter((cell) => cell.getAttribute('tabindex') === '0');
    expect(tabbable).toHaveLength(1);
    expect(tabbable[0]).toHaveAttribute('data-cell', '5-22');
    act(() => tabbable[0].focus());
    expect(screen.getByTestId('heatmap-readout')).toHaveTextContent('土曜 22時台・7本');
    fireEvent.keyDown(tabbable[0], { key: 'ArrowRight' });
    const next = within(pc).getByTestId('heatmap-cell-5-23');
    expect(next).toHaveFocus();
    expect(next).toHaveAttribute('tabindex', '0');
    expect(tabbable[0]).toHaveAttribute('tabindex', '-1');
    expect(screen.getByTestId('heatmap-readout')).toHaveTextContent('土曜 23時台・2本');
    fireEvent.keyDown(next, { key: 'ArrowUp' });
    expect(within(pc).getByTestId('heatmap-cell-4-23')).toHaveFocus();
  });

  it('says every weekday that ties for the most (#419 review)', () => {
    renderIt(grid((weekday, hour) => (hour === 22 && (weekday === 5 || weekday === 6) ? 9 : 0)));
    expect(screen.getByTestId('heatmap-headline')).toHaveTextContent(
      '配信がいちばん多いのは 土曜、日曜。',
    );
  });

  it('says which day has the most stream starts in English, naming ties together', () => {
    const { rerender } = render(
      <ActivityHeatmap
        heatmap={grid((weekday, hour) => (weekday === 0 && hour === 22 ? 9 : hour === 22 ? 1 : 0))}
        labels={en.activity.heatmap}
        locale="en"
      />,
    );
    expect(screen.getByTestId('heatmap-headline')).toHaveTextContent(
      'Monday has the most stream starts. On every day, the busiest hour is 22:00',
    );
    rerender(
      <ActivityHeatmap
        heatmap={grid((weekday, hour) => (hour === 22 && weekday < 2 ? 9 : 0))}
        labels={en.activity.heatmap}
        locale="en"
      />,
    );
    expect(screen.getByTestId('heatmap-headline')).toHaveTextContent(
      'Monday and Tuesday have the most stream starts.',
    );
  });

  it('names the busiest square when a weekday ties two hours (#419 review)', () => {
    renderIt(grid((weekday, hour) => (hour === 22 || (weekday === 0 && hour === 21) ? 10 : 0)));
    expect(screen.getByTestId('heatmap-headline')).not.toHaveTextContent('どの曜日も');
  });

  it('says the date of the data', () => {
    renderIt(
      grid(() => 1),
      '2026-12-03T18:00:00Z',
    );
    expect(screen.getByTestId('heatmap-as-of')).toHaveTextContent('2026年12月4日時点のデータ。');
  });

  describe('the viewer’s clock on /en (#431)', () => {
    const EVERY_DAY_22 = grid((weekday, hour) => (hour === 22 ? 10 + weekday : 1));
    const renderEn = (timeZone: string | null) =>
      render(
        <ActivityHeatmap
          heatmap={EVERY_DAY_22}
          labels={en.activity.heatmap}
          locale="en"
          timeZone={timeZone}
        />,
      );
    // 4 December 2026: New York is on EST, 14 hours behind Japan.
    const atDecember4 = () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date('2026-12-04T00:00:00Z'));
    };
    afterEach(() => {
      vi.useRealTimers();
    });

    it('adds New York’s hour to the sentence, under the axis and beside the phone grid', () => {
      atDecember4();
      renderEn('America/New_York');
      // On its own line, under the sentence (#449 review).
      expect(screen.getByTestId('heatmap-headline')).toHaveTextContent(
        /the busiest hour is 22:00$/,
      );
      expect(screen.getByTestId('heatmap-headline-local')).toHaveTextContent(
        /^22:00 in Japan is 8\sAM for you\.$/,
      );
      expect(screen.getByTestId('heatmap-local-axis-pc')).toHaveTextContent(
        /^‹10a‹1p‹4p‹7p‹10p1a4a7a8a$/,
      );
      // Both rows of the other-clock axis line up with the squares too (#449, #450).
      const local = screen.getByTestId('heatmap-local-axis-pc');
      expectUnderColumns(local.parentElement?.children[1] as HTMLElement, [
        [0, '0'],
        [3, '3'],
        [6, '6'],
        [9, '9'],
        [12, '12'],
        [15, '15'],
        [18, '18'],
        [21, '21'],
        [22, '22'],
      ]);
      expectUnderColumns(local, [
        [0, '‹10a'],
        [3, '‹1p'],
        [6, '‹4p'],
        [9, '‹7p'],
        [12, '‹10p'],
        [15, '1a'],
        [18, '4a'],
        [21, '7a'],
        [22, '8a'],
      ]);
      expect(screen.getByTestId('heatmap-local-hour-0')).toHaveTextContent(/^10\sAM ‹$/);
      expect(screen.getByTestId('heatmap-local-hour-22')).toHaveTextContent(/^8\sAM$/);
      expect(screen.getByTestId('heatmap-local-hour-1')).toBeEmptyDOMElement();
      expect(screen.getByTestId('heatmap-local-caption')).toHaveTextContent(
        /Second row: the same hour in New York at today's offset \(−14h\)\. ‹ is the day before: Monday 6:00 in Japan is Sunday 4\sPM for you\./,
      );
      // The squares stay Japan's, and their names add the viewer's weekday and time,
      // which the labels show but a screen reader can't reach (#449 review).
      expect(screen.getAllByTestId('heatmap-cell-5-22')[0]).toHaveAccessibleName(
        /^Saturday 22:00 · 15 streams · Saturday 8\sAM for you$/,
      );
      expect(screen.getAllByTestId('heatmap-cell-0-6')[0]).toHaveAccessibleName(
        /^Monday 6:00 · 1 streams · Sunday 4\sPM for you$/,
      );
    });

    it('moves to the new offset when an open page crosses a daylight saving change', () => {
      // 1 November 2026, 1:30 AM EDT in New York: 30 minutes before the change to EST.
      vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
      vi.setSystemTime(new Date('2026-11-01T05:30:00Z'));
      renderEn('America/New_York');
      expect(screen.getByTestId('heatmap-headline-local')).toHaveTextContent(
        /^22:00 in Japan is 9\sAM for you\.$/,
      );
      // An hour later the page checks again: EST, 14 hours behind.
      act(() => {
        vi.advanceTimersByTime(60 * 60 * 1000);
      });
      expect(screen.getByTestId('heatmap-headline-local')).toHaveTextContent(
        /^22:00 in Japan is 8\sAM for you\.$/,
      );
    });

    it('takes the PC example from the labels shown below 1280px', () => {
      // UTC+8 (Perth), busiest at 1:00: only 0:00 crosses a day, and below 1280px it
      // is left out beside 1:00, so only the wide caption explains the mark.
      atDecember4();
      render(
        <ActivityHeatmap
          heatmap={grid((weekday, hour) => (hour === 1 ? 10 + weekday : 1))}
          labels={en.activity.heatmap}
          locale="en"
          timeZone="Australia/Perth"
        />,
      );
      const caption = screen.getByTestId('heatmap-local-caption');
      const narrow = caption.querySelector('.xl\\:hidden');
      const wide = caption.querySelector('.xl\\:inline');
      expect(narrow).toBeEmptyDOMElement();
      expect(wide).toHaveTextContent(/‹ is the day before: Monday 0:00 in Japan is Sunday 11\sPM/);
    });

    it('marks the day after for a viewer ahead of Japan', () => {
      atDecember4();
      renderEn('Pacific/Auckland');
      // In words, so a screen reader reads it (#449 review).
      expect(screen.getByTestId('heatmap-headline-local')).toHaveTextContent(
        /^22:00 in Japan is 2\sAM the day after for you\.$/,
      );
      // The example is a labelled hour that has the mark: 22:00, the last one.
      expect(screen.getByTestId('heatmap-local-caption')).toHaveTextContent(
        /› is the day after: Sunday 22:00 in Japan is Monday 2\sAM for you\./,
      );
    });

    it('explains no mark when no label has one: Darwin, half an hour ahead', () => {
      atDecember4();
      renderEn('Australia/Darwin');
      const caption = screen.getByTestId('heatmap-local-caption');
      // The PC sentence, then the phone one: neither explains a mark.
      expect(caption).toHaveTextContent(
        "Second row: the same hour in Darwin at today's offset (+0.5h).Right: the same hour in Darwin at today's offset.",
      );
      expect(caption).not.toHaveTextContent(/[‹›]/);
      expect(screen.getByTestId('heatmap-local-axis-pc')).not.toHaveTextContent(/[‹›]/);
      expect(screen.getByTestId('heatmap-headline-local')).toHaveTextContent(
        /^22:00 in Japan is 10:30\sPM for you\.$/,
      );
    });

    it('explains the mark from the one label that has it: Sydney, 2 hours ahead', () => {
      atDecember4();
      renderEn('Australia/Sydney');
      expect(screen.getByTestId('heatmap-local-axis-pc')).toHaveTextContent('›12a');
      expect(screen.getByTestId('heatmap-local-caption')).toHaveTextContent(
        /› is the day after: Sunday 22:00 in Japan is Monday 12\sAM for you\./,
      );
    });

    it('leaves out the label next to the busiest one when labels have minutes', () => {
      atDecember4();
      renderEn('Asia/Kolkata');
      const axis = screen.getByTestId('heatmap-local-axis-pc');
      // 21:00 (5:30 PM) is left out beside 22:00 (6:30 PM).
      expect(axis).toHaveTextContent(/2:30p6:30p$/);
    });

    it('keeps the label next to the busiest one from 1280px for whole hours', () => {
      atDecember4();
      renderEn('America/New_York');
      const seven = within(screen.getByTestId('heatmap-local-axis-pc')).getByText('7a');
      expect(seven).toHaveClass('hidden', 'xl:block');
    });

    it('adds nothing for a viewer on Japan’s clock, with room only under the head script’s mark', () => {
      renderEn('Asia/Tokyo');
      const local = screen.getByTestId('heatmap-headline-local');
      expect(local).toBeEmptyDOMElement();
      expect(local).toHaveClass('hidden', 'viewer-other:block');
      const caption = screen.getByTestId('heatmap-local-caption');
      expect(caption).toBeEmptyDOMElement();
      expect(caption).toHaveClass('hidden', 'viewer-other:block');
      expect(screen.getByTestId('heatmap-axis-pc-other')).toHaveClass(
        'hidden',
        'viewer-other:grid',
      );
      // The axis before #431 is the one shown, each hour over its column (#450).
      expect(screen.getByTestId('heatmap-axis-pc')).toHaveClass('viewer-other:hidden');
      expectUnderColumns(screen.getByTestId('heatmap-axis-pc-hours'), [
        [0, '0:00'],
        [6, '6:00'],
        [12, '12:00'],
        [18, '18:00'],
        [23, '23:00'],
      ]);
      // Square names stay Japan's only.
      expect(screen.getAllByTestId('heatmap-cell-5-22')[0]).toHaveAccessibleName(
        'Saturday 22:00 · 15 streams',
      );
      expect(screen.getByTestId('heatmap-local-hour-0')).toHaveClass(
        'hidden',
        'viewer-other:block',
      );
      expect(screen.getByTestId('heatmap-grid-phone').firstElementChild).toHaveClass(
        'grid-cols-[40px_repeat(7,minmax(0,1fr))]',
        'viewer-other:grid-cols-[40px_repeat(7,minmax(0,1fr))_56px]',
      );
    });

    it('is Japan time only in the server’s HTML', () => {
      const html = renderToString(
        <ActivityHeatmap heatmap={EVERY_DAY_22} labels={en.activity.heatmap} locale="en" />,
      );
      expect(html).not.toContain('for you');
      expect(html).toContain('data-testid="heatmap-local-caption"');
    });

    it('never shows it on /ja', () => {
      render(
        <ActivityHeatmap
          heatmap={EVERY_DAY_22}
          labels={ja.activity.heatmap}
          locale="ja"
          timeZone="America/New_York"
        />,
      );
      expect(screen.queryByTestId('heatmap-headline-local')).not.toBeInTheDocument();
      expect(screen.queryByTestId('heatmap-local-caption')).not.toBeInTheDocument();
      expect(screen.queryByTestId('heatmap-local-hour-0')).not.toBeInTheDocument();
      // The PC hours as before #431, each over its own column (#450).
      expect(screen.getByTestId('heatmap-axis-pc')).not.toHaveClass('viewer-other:hidden');
      expectUnderColumns(screen.getByTestId('heatmap-axis-pc-hours'), [
        [0, '0時'],
        [6, '6時'],
        [12, '12時'],
        [18, '18時'],
        [23, '23時'],
      ]);
    });
  });

  it('says so when there are no streams', () => {
    renderIt(buildActivityHeatmap([]));
    expect(screen.getByTestId('heatmap-empty')).toHaveTextContent(ja.activity.heatmap.empty);
  });
});

describe('moveInHeatmap', () => {
  const at = { weekday: 3, hour: 10 };

  it('follows the grid as drawn: hours across on a PC, down on a phone', () => {
    expect(moveInHeatmap(at, 'ArrowRight', 'across')).toEqual({ weekday: 3, hour: 11 });
    expect(moveInHeatmap(at, 'ArrowDown', 'across')).toEqual({ weekday: 4, hour: 10 });
    expect(moveInHeatmap(at, 'ArrowDown', 'down')).toEqual({ weekday: 3, hour: 11 });
    expect(moveInHeatmap(at, 'ArrowRight', 'down')).toEqual({ weekday: 4, hour: 10 });
  });

  it('stops at the edges, and Home and End go to the ends of the row', () => {
    expect(moveInHeatmap({ weekday: 0, hour: 0 }, 'ArrowLeft', 'across')).toEqual({
      weekday: 0,
      hour: 0,
    });
    expect(moveInHeatmap({ weekday: 6, hour: 23 }, 'ArrowDown', 'across')).toEqual({
      weekday: 6,
      hour: 23,
    });
    expect(moveInHeatmap(at, 'End', 'across')).toEqual({ weekday: 3, hour: 23 });
    expect(moveInHeatmap(at, 'Home', 'down')).toEqual({ weekday: 0, hour: 10 });
  });

  it('ignores other keys', () => {
    expect(moveInHeatmap(at, 'a', 'across')).toBeNull();
  });
});

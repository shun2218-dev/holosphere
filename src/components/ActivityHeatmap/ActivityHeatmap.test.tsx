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
      expect(screen.getByTestId('heatmap-headline')).toHaveTextContent(
        /the busiest hour is 22:00 in Japan, 8\sAM for you\.$/,
      );
      expect(screen.getByTestId('heatmap-local-axis-pc')).toHaveTextContent(
        /^‹10a‹1p‹4p‹7p‹10p1a4a7a8a$/,
      );
      expect(screen.getByTestId('heatmap-local-hour-0')).toHaveTextContent(/^10\sAM ‹$/);
      expect(screen.getByTestId('heatmap-local-hour-22')).toHaveTextContent(/^8\sAM$/);
      expect(screen.getByTestId('heatmap-local-hour-1')).toBeEmptyDOMElement();
      expect(screen.getByTestId('heatmap-local-caption')).toHaveTextContent(
        /Second row: the same hour in New York at today's offset \(−14h\)\. ‹ is the day before: Monday 6:00 in Japan is Sunday 4\sPM for you\./,
      );
      // The squares stay Japan's.
      expect(screen.getAllByTestId('heatmap-cell-5-22')[0]).toHaveAccessibleName(
        'Saturday 22:00 · 15 streams',
      );
    });

    it('marks the day after for a viewer ahead of Japan', () => {
      atDecember4();
      renderEn('Pacific/Auckland');
      expect(screen.getByTestId('heatmap-headline-local')).toHaveTextContent(/›2\sAM for you\.$/);
      expect(screen.getByTestId('heatmap-local-caption')).toHaveTextContent(
        /› is the day after: Sunday 23:00 in Japan is Monday 3\sAM for you\./,
      );
    });

    it('adds nothing for a viewer on Japan’s clock, but keeps the room', () => {
      renderEn('Asia/Tokyo');
      expect(screen.queryByTestId('heatmap-headline-local')).not.toBeInTheDocument();
      expect(screen.getByTestId('heatmap-local-caption')).toBeEmptyDOMElement();
      expect(screen.getByTestId('heatmap-local-axis-pc')).toBeEmptyDOMElement();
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

import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import {
  type ActivityHeatmap as ActivityHeatmapData,
  buildActivityHeatmap,
} from '@/domain/heatmap';
import ja from '@/i18n/dictionaries/ja.json';

import { ActivityHeatmap } from './ActivityHeatmap';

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
    expect(screen.getByTestId('heatmap-grid-pc')).toHaveClass('hidden', 'md:block');
    expect(screen.getByTestId('heatmap-grid-phone')).toHaveClass('md:hidden');
    expect(screen.getAllByTestId('heatmap-cell-0-0')).toHaveLength(2);
  });

  it('gives screen readers a table of the totals', () => {
    renderIt(grid((_, hour) => (hour === 21 ? 3 : 0)));
    expect(screen.getByRole('table')).toHaveTextContent('土曜321時台');
  });

  it('says the date of the data', () => {
    renderIt(
      grid(() => 1),
      '2026-12-03T18:00:00Z',
    );
    expect(screen.getByTestId('heatmap-as-of')).toHaveTextContent('2026年12月4日時点のデータ。');
  });

  it('says so when there are no streams', () => {
    renderIt(buildActivityHeatmap([]));
    expect(screen.getByTestId('heatmap-empty')).toHaveTextContent(ja.activity.heatmap.empty);
  });
});

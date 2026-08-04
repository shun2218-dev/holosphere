import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { buildCategoryTrends } from '@/domain/tag/category-trends';
import type { Stream } from '@/domain/types';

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

// Two distinct months so a trend (>= 2 buckets) renders.
const streams: Stream[] = [
  make('a', '2024-01-04T00:00:00Z', ['game']),
  make('b', '2024-01-20T00:00:00Z', ['singing_stream']),
  make('c', '2024-02-04T00:00:00Z', ['game']),
  make('d', '2024-02-10T00:00:00Z', ['chatting']),
];

// The component takes the prebuilt trends (as the pages compute them server-side).
const trendsOf = (input: readonly Stream[]) => ({
  week: buildCategoryTrends(input, 'week'),
  month: buildCategoryTrends(input, 'month'),
  year: buildCategoryTrends(input, 'year'),
});

describe('<GameCategoryTrends />', () => {
  it('renders the chart with a legend of the categories present', () => {
    render(<GameCategoryTrends trendsByGranularity={trendsOf(streams)} />);
    expect(screen.getByTestId('category-trends')).toBeInTheDocument();
    expect(screen.getByTestId('trends-overlay')).toBeInTheDocument();
    const legend = screen.getByLabelText('Category legend');
    expect(legend).toHaveTextContent('Game');
    expect(legend).toHaveTextContent('Singing');
    expect(legend).toHaveTextContent('Chatting');
  });

  it('toggles the metric and reflects it in aria-pressed', async () => {
    const user = userEvent.setup();
    render(<GameCategoryTrends trendsByGranularity={trendsOf(streams)} />);
    const minutes = screen.getByTestId('trends-metric-minutes');
    expect(minutes).toHaveAttribute('aria-pressed', 'false');
    await user.click(minutes);
    expect(minutes).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('trends-metric-streams')).toHaveAttribute('aria-pressed', 'false');
  });

  it('switches granularity', async () => {
    const user = userEvent.setup();
    render(<GameCategoryTrends trendsByGranularity={trendsOf(streams)} />);
    const year = screen.getByTestId('trends-granularity-year');
    await user.click(year);
    expect(year).toHaveAttribute('aria-pressed', 'true');
  });

  it('exposes a per-category totals table for screen readers', () => {
    render(<GameCategoryTrends trendsByGranularity={trendsOf(streams)} />);
    // game has 2 streams across the range.
    const gameRow = screen.getByRole('row', { name: /Game 2 120/ });
    expect(gameRow).toBeInTheDocument();
  });

  it('shows a friendly note when there is not enough history for a trend', () => {
    render(
      <GameCategoryTrends
        trendsByGranularity={trendsOf([make('only', '2024-01-04T00:00:00Z', ['game'])])}
      />,
    );
    expect(screen.getByTestId('trends-empty')).toHaveTextContent('Not enough history');
  });

  it('shows the empty state with no streams', () => {
    render(<GameCategoryTrends trendsByGranularity={trendsOf([])} />);
    expect(screen.getByTestId('trends-empty')).toHaveTextContent('No stream activity');
  });
});

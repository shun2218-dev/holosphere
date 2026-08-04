import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { GrowthPoint, GrowthSeries } from '@/domain/talent/growth';

import { GrowthSparkline } from './GrowthSparkline';

const point = (
  date: string,
  views: number | null,
  viewVelocity: number | null = null,
): GrowthPoint => ({
  date,
  views,
  likes: null,
  comments: null,
  viewVelocity,
});

const series = (overrides: Partial<GrowthSeries> = {}): GrowthSeries => ({
  points: [point('2024-03-01', 100), point('2024-03-02', 150), point('2024-03-03', 220, 40)],
  hasData: true,
  videoCount: 3,
  latestViews: 220,
  viewsGained: 120,
  velocityWindowDays: 7,
  spanDays: 2,
  latestCapturedAt: '2024-03-03T18:00:00.000Z',
  ...overrides,
});

const EMPTY: GrowthSeries = {
  points: [],
  hasData: false,
  videoCount: 0,
  latestViews: null,
  viewsGained: null,
  velocityWindowDays: 7,
  spanDays: 0,
  latestCapturedAt: null,
};

describe('<GrowthSparkline />', () => {
  it('renders the encouraging empty state with no data', () => {
    render(<GrowthSparkline series={EMPTY} />);
    expect(screen.getByTestId('growth-sparkline-empty')).toBeInTheDocument();
    expect(screen.queryByTestId('growth-sparkline-svg')).not.toBeInTheDocument();
  });

  it('falls back to the empty state when every count is hidden (no line)', () => {
    render(
      <GrowthSparkline
        series={series({
          points: [point('2024-03-01', null), point('2024-03-02', null)],
          latestViews: null,
          viewsGained: null,
        })}
      />,
    );
    expect(screen.getByTestId('growth-sparkline-empty')).toBeInTheDocument();
    expect(screen.queryByTestId('growth-sparkline-svg')).not.toBeInTheDocument();
  });

  it('renders the sparkline SVG and a labelled graphic when there is data', () => {
    render(<GrowthSparkline series={series()} />);
    const svg = screen.getByTestId('growth-sparkline-svg');
    expect(svg).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /view-growth trend/i })).toBeInTheDocument();
    // A drawn line path exists.
    expect(svg.querySelector('path[stroke]')).not.toBeNull();
  });

  it('surfaces the gained-views summary and the "data as of" provenance', () => {
    render(<GrowthSparkline series={series()} />);
    expect(screen.getByTestId('growth-sparkline-summary')).toHaveTextContent(/streams over/i);
    expect(screen.getByText(/Data as of/i)).toBeInTheDocument();
    expect(screen.getByText(/views\/day/i)).toBeInTheDocument();
  });

  it('omits the summary line when the gained total is unknown', () => {
    render(<GrowthSparkline series={series({ viewsGained: null })} />);
    expect(screen.queryByTestId('growth-sparkline-summary')).not.toBeInTheDocument();
    // Still draws the line.
    expect(screen.getByTestId('growth-sparkline-svg')).toBeInTheDocument();
  });
});

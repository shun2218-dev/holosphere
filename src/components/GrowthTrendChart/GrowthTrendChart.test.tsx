import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { buildGrowthSeries, type GrowthSample, type GrowthSeries } from '@/domain/talent/growth';

import { GrowthTrendChart } from './GrowthTrendChart';

const populated: GrowthSeries = buildGrowthSeries(
  Array.from({ length: 6 }, (_, i): GrowthSample => {
    const day = String(i + 1).padStart(2, '0');
    return {
      videoId: 'v1',
      capturedAt: `2024-03-${day}T06:00:00Z`,
      viewCount: 1000 + i * 120,
      likeCount: 50 + i * 6,
      commentCount: 10 + i,
    };
  }),
);

describe('<GrowthTrendChart />', () => {
  it('renders the encouraging empty state when there is no drawable series', () => {
    render(<GrowthTrendChart series={buildGrowthSeries([])} />);
    expect(screen.getByTestId('growth-trend')).toBeInTheDocument();
    expect(screen.getByTestId('growth-trend-empty')).toBeInTheDocument();
    // Never a zero / deficit — just an encouraging message (R6 / principle 1).
    expect(screen.queryByText('0')).not.toBeInTheDocument();
  });

  it('treats a single reading as not-enough-data', () => {
    const lone = buildGrowthSeries([
      {
        videoId: 'v1',
        capturedAt: '2024-03-01T06:00:00Z',
        viewCount: 100,
        likeCount: null,
        commentCount: null,
      },
    ]);
    render(<GrowthTrendChart series={lone} />);
    expect(screen.getByTestId('growth-trend-empty')).toBeInTheDocument();
  });

  it('hands off to the desktop-gated loader (skeleton, no Recharts) when data exists', () => {
    // jsdom stubs matchMedia to non-matching, so the loader renders the skeleton and
    // never imports Recharts — proving the chart JS is desktop-gated, not eager.
    expect(populated.hasData).toBe(true);
    render(<GrowthTrendChart series={populated} />);
    expect(screen.getByTestId('growth-trend')).toBeInTheDocument();
    expect(screen.getByTestId('growth-chart-skeleton')).toBeInTheDocument();
    expect(screen.queryByTestId('growth-trend-empty')).not.toBeInTheDocument();
  });
});

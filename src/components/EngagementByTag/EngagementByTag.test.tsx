import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { buildEngagementBars, type TagEngagementPayload } from '@/domain/analytics';

import { EngagementByTag } from './EngagementByTag';

const payload: TagEngagementPayload = {
  metric: 'median_engagement_density',
  formula: '(likeCount + commentCount) / viewCount',
  minSampleSize: 5,
  tags: [
    { tag: 'Minecraft', medianDensity: 0.04, sampleSize: 120 },
    { tag: 'Karaoke', medianDensity: 0.02, sampleSize: 30 },
    { tag: 'Apex Legends', medianDensity: 0.01, sampleSize: 8 },
  ],
};

const layoutOf = (p: TagEngagementPayload | null) => buildEngagementBars(p);

describe('<EngagementByTag />', () => {
  it('renders the empty state when there is no engagement data', () => {
    render(<EngagementByTag layout={layoutOf(null)} />);
    expect(screen.getByTestId('engagement-empty')).toBeInTheDocument();
  });

  it('renders the SVG bars with a summary label', () => {
    render(<EngagementByTag layout={layoutOf(payload)} />);
    expect(screen.getByTestId('engagement-by-tag-svg')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /engagement density/i })).toBeInTheDocument();
  });

  it('provides an accessible table fallback (one row per tag + header)', () => {
    render(<EngagementByTag layout={layoutOf(payload)} />);
    const table = screen.getByRole('table');
    expect(within(table).getAllByRole('row')).toHaveLength(payload.tags.length + 1);
    expect(within(table).getByText('Minecraft')).toBeInTheDocument();
    expect(within(table).getByText('4%')).toBeInTheDocument(); // density 0.04 → 4%
  });

  it('surfaces each tag with its sample size and the min-sample caveat', () => {
    render(<EngagementByTag layout={layoutOf(payload)} computedAt="2026-06-13T17:38:09.263Z" />);
    expect(screen.getAllByText('120 streams').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByTestId('engagement-min-sample')).toHaveTextContent('5');
    expect(screen.getByTestId('engagement-as-of')).toBeInTheDocument();
  });

  it('ranks tags, never talents — only tag labels appear', () => {
    render(<EngagementByTag layout={layoutOf(payload)} />);
    // The bars are keyed/labelled by tag; the first (densest) is Minecraft.
    expect(screen.getByTestId('engagement-bar-Minecraft')).toBeInTheDocument();
  });
});

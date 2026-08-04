import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { DevotionTrend } from '@/domain/talent/devotion';

import { DevotionMeter } from './DevotionMeter';

const upTrend: DevotionTrend = { values: [0.04, 0.06, 0.09], direction: 'up' };

describe('<DevotionMeter />', () => {
  it('renders the empty state when both ratios are hidden/absent', () => {
    render(<DevotionMeter warmth={null} conversation={null} />);
    expect(screen.getByTestId('devotion-empty')).toBeInTheDocument();
    expect(screen.queryByTestId('devotion-warmth')).not.toBeInTheDocument();
  });

  it('renders both textures with real percentages when both ratios are present', () => {
    render(<DevotionMeter warmth={0.05} conversation={0.012} />);
    expect(screen.getByTestId('devotion-warmth')).toHaveTextContent('5%');
    expect(screen.getByTestId('devotion-conversation')).toHaveTextContent('1.2%');
    // No hidden notes when both are present.
    expect(screen.queryByTestId('devotion-warmth-hidden')).not.toBeInTheDocument();
    expect(screen.queryByTestId('devotion-conversation-hidden')).not.toBeInTheDocument();
  });

  it('omits warmth entirely when likes are hidden — a note, never 0%', () => {
    render(<DevotionMeter warmth={null} conversation={0.012} />);
    expect(screen.getByTestId('devotion-warmth-hidden')).toBeInTheDocument();
    expect(screen.getByTestId('devotion-conversation')).toHaveTextContent('1.2%');
    // The load-bearing rule: a hidden ratio never renders as a fabricated 0%.
    expect(screen.queryByText('0%')).not.toBeInTheDocument();
  });

  it('omits conversation entirely when comments are disabled — a note, never 0%', () => {
    render(<DevotionMeter warmth={0.05} conversation={null} />);
    expect(screen.getByTestId('devotion-conversation-hidden')).toBeInTheDocument();
    expect(screen.getByTestId('devotion-warmth')).toHaveTextContent('5%');
    expect(screen.queryByText('0%')).not.toBeInTheDocument();
  });

  it('renders a genuine 0 ratio as 0% (a real value, distinct from a hidden null)', () => {
    render(<DevotionMeter warmth={0} conversation={0.012} />);
    // A real zero IS shown — only hidden (null) counts are omitted.
    expect(screen.getByTestId('devotion-warmth')).toHaveTextContent('0%');
    expect(screen.queryByTestId('devotion-warmth-hidden')).not.toBeInTheDocument();
  });

  it('draws the trend sparkline and the direction word when the trend has a line', () => {
    render(<DevotionMeter warmth={0.05} conversation={0.012} trend={upTrend} />);
    expect(screen.getByTestId('devotion-trend-svg')).toBeInTheDocument();
    expect(screen.getByText('warming')).toBeInTheDocument();
    // The sparkline carries an accessible label naming the direction.
    expect(screen.getByRole('img', { name: /warming/i })).toBeInTheDocument();
  });

  it('omits the sparkline when fewer than two trend points are known', () => {
    const sparse: DevotionTrend = { values: [null, 0.05], direction: null };
    render(<DevotionMeter warmth={0.05} conversation={0.012} trend={sparse} />);
    expect(screen.queryByTestId('devotion-trend')).not.toBeInTheDocument();
  });

  it('surfaces provenance: "across N uploads" and the snapshot compute time', () => {
    render(
      <DevotionMeter
        warmth={0.05}
        conversation={0.012}
        videoCount={42}
        computedAt="2026-06-18T05:30:00Z"
      />,
    );
    expect(screen.getByTestId('devotion-meter')).toHaveTextContent('across 42 uploads');
    expect(screen.getByTestId('devotion-as-of')).toBeInTheDocument();
  });

  it('is no-shaming: shows the own-numbers footnote, never a peer comparison', () => {
    render(<DevotionMeter warmth={0.05} conversation={0.012} />);
    expect(screen.getByTestId('devotion-footnote')).toHaveTextContent(/never ranked against/i);
  });

  it('compact (per-video) variant renders the caption and drops the trend + footer', () => {
    render(
      <DevotionMeter
        variant="compact"
        warmth={0.09}
        conversation={0.03}
        trend={upTrend}
        computedAt="2026-06-18T05:30:00Z"
        caption={<a href="https://example.test">Birthday live</a>}
      />,
    );
    expect(screen.getByText('Birthday live')).toBeInTheDocument();
    expect(screen.getByTestId('devotion-warmth')).toHaveTextContent('9%');
    // Compact omits the provenance footer and the trend.
    expect(screen.queryByTestId('devotion-footnote')).not.toBeInTheDocument();
    expect(screen.queryByTestId('devotion-trend')).not.toBeInTheDocument();
  });
});

import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { FandomPulsePoint } from '@/domain/analytics';

import { FandomPulse } from './FandomPulse';

function point(capturedAt: string, viewsPerDay: number, contributors = 5): FandomPulsePoint {
  return { capturedAt, viewsPerDay, likesPerDay: null, commentsPerDay: null, contributors };
}

const points: FandomPulsePoint[] = [
  point('2026-06-14T00:00:00Z', 120_000),
  point('2026-06-14T12:00:00Z', 138_000),
  point('2026-06-15T00:00:00Z', 151_000),
  point('2026-06-15T12:00:00Z', 144_000),
];

describe('<FandomPulse />', () => {
  it('renders the empty state when there are no points', () => {
    render(<FandomPulse points={[]} />);
    expect(screen.getByTestId('fandom-pulse-empty')).toBeInTheDocument();
    expect(screen.queryByTestId('fandom-pulse-svg')).not.toBeInTheDocument();
  });

  it('renders the empty state when there is only a single point (no drawable line)', () => {
    render(<FandomPulse points={[point('2026-06-15T00:00:00Z', 100_000)]} />);
    expect(screen.getByTestId('fandom-pulse-empty')).toBeInTheDocument();
  });

  it('renders the heartbeat line from two or more points', () => {
    render(<FandomPulse points={points} />);
    expect(screen.getByTestId('fandom-pulse-svg')).toBeInTheDocument();
    expect(screen.queryByTestId('fandom-pulse-empty')).not.toBeInTheDocument();
  });

  it('uses honest "updated twice daily" copy and never a realtime framing', () => {
    render(<FandomPulse points={points} />);
    const caption = screen.getByTestId('fandom-pulse-caption');
    expect(caption).toHaveTextContent(/updated twice daily/i);
    expect(caption).not.toHaveTextContent(/real[- ]?time|right now|live/i);
  });

  it('surfaces the snapshot compute time as provenance when provided', () => {
    render(<FandomPulse points={points} computedAt="2026-06-15T12:30:00Z" />);
    expect(screen.getByTestId('fandom-pulse-as-of')).toBeInTheDocument();
  });

  it('omits the provenance line when no compute time is given', () => {
    render(<FandomPulse points={points} />);
    expect(screen.queryByTestId('fandom-pulse-as-of')).not.toBeInTheDocument();
  });
});

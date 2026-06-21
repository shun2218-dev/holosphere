import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { Comeback, type ComebackRow } from './Comeback';

const rows: ComebackRow[] = [
  {
    rank: 1,
    videoId: 'karaoke21',
    talentId: 'pekora',
    talentName: 'Usada Pekora',
    talentColor: '#5fd0ff',
    title: '2021 karaoke, somehow trending again',
    viewsPerDay: 6000,
    surgeRatio: 60.4,
    ageDays: 885, // ~2.4 years
    spark: [1_000_000, 1_000_010, 1_004_020],
  },
  {
    rank: 2,
    videoId: 'oldcollab',
    talentId: 'marine',
    talentName: 'Houshou Marine',
    talentColor: '#ff5f8c',
    title: 'forgotten collab back in the feed',
    viewsPerDay: 2400,
    surgeRatio: 3.4,
    ageDays: 400, // ~1.1 years
    spark: [500_000, 502_400],
  },
  {
    rank: 3,
    videoId: 'lonepoint',
    talentId: 'pekora',
    talentName: 'Usada Pekora',
    talentColor: '#5fd0ff',
    title: 'single-point stream',
    viewsPerDay: 1500,
    surgeRatio: 30,
    ageDays: 60, // ~2 months
    spark: [800_000], // < 2 known points → no drawable sparkline
  },
];

describe('<Comeback />', () => {
  it('renders the empty state when there are no rows', () => {
    render(<Comeback rows={[]} />);
    expect(screen.getByTestId('comeback-empty')).toBeInTheDocument();
  });

  it('links each title to its YouTube watch page in a new tab', () => {
    render(<Comeback rows={rows} />);
    const link = screen.getByTestId('comeback-link-karaoke21');
    expect(link).toHaveAttribute('href', 'https://www.youtube.com/watch?v=karaoke21');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('orders the rows by the prebuilt rank (most dramatic resurgence first)', () => {
    render(<Comeback rows={rows} />);
    const order = screen.getAllByTestId(/^comeback-link-/).map((el) => el.getAttribute('href'));
    expect(order[0]).toContain('karaoke21');
    expect(order[1]).toContain('oldcollab');
  });

  it('shows the surge multiple and the truthful "trending again" framing (no live counter)', () => {
    render(<Comeback rows={rows} />);
    expect(screen.getByText(/6K views\/day/)).toBeInTheDocument();
    expect(screen.getByText(/60× its usual pace/)).toBeInTheDocument(); // 60.4 → whole number
    expect(screen.getByText(/3\.4× its usual pace/)).toBeInTheDocument(); // modest → one decimal
    expect(screen.getAllByText('↻ trending again over the last 24h').length).toBe(rows.length);
    expect(screen.getByTestId('comeback-footnote')).toHaveTextContent(/genuine resurgence/i);
  });

  it('surfaces each video age as a relative "first aired …" chip (it is an old video)', () => {
    render(<Comeback rows={rows} />);
    expect(screen.getByText(/first aired 2 years ago/)).toBeInTheDocument();
    expect(screen.getByText(/first aired 1 year ago/)).toBeInTheDocument();
    expect(screen.getByText(/first aired 2 months ago/)).toBeInTheDocument();
  });

  it('draws a sparkline only when there are at least two known points', () => {
    render(<Comeback rows={rows} />);
    expect(screen.getByTestId('comeback-spark-karaoke21')).toBeInTheDocument();
    expect(screen.queryByTestId('comeback-spark-lonepoint')).not.toBeInTheDocument();
  });

  it('surfaces the snapshot compute time as provenance when provided', () => {
    render(<Comeback rows={rows} computedAt="2026-06-17T05:30:00Z" />);
    expect(screen.getByTestId('comeback-as-of')).toBeInTheDocument();
  });
});

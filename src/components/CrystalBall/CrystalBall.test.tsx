import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { CrystalBall, type CrystalBallRow } from './CrystalBall';

const rows: CrystalBallRow[] = [
  {
    videoId: 'cusp1m',
    talentId: 'pekora',
    talentName: 'Usada Pekora',
    talentColor: '#5fd0ff',
    title: 'almost a million',
    currentViews: 990_000,
    targetMilestone: 1_000_000,
    progress: 0.99,
    viewsPerDay: 5000,
    etaDaysSoonest: 1,
    etaDaysLatest: 3, // near → days
  },
  {
    videoId: 'road5m',
    talentId: 'marine',
    talentName: 'Houshou Marine',
    talentColor: '#ff5f8c',
    title: 'climbing to five million',
    currentViews: 4_200_000,
    targetMilestone: 5_000_000,
    progress: 0.84,
    viewsPerDay: 30_000,
    etaDaysSoonest: 21,
    etaDaysLatest: 40, // mid → weeks
  },
  {
    videoId: 'road10m',
    talentId: 'pekora',
    talentName: 'Usada Pekora',
    talentColor: '#5fd0ff',
    title: 'the long road to ten million',
    currentViews: 8_500_000,
    targetMilestone: 10_000_000,
    progress: 0.85,
    viewsPerDay: 12_000,
    etaDaysSoonest: 95,
    etaDaysLatest: 140, // far → months
  },
];

describe('<CrystalBall />', () => {
  it('renders the empty state when there are no rows', () => {
    render(<CrystalBall rows={[]} />);
    expect(screen.getByTestId('crystal-ball-empty')).toBeInTheDocument();
  });

  it('links each title to its YouTube watch page in a new tab', () => {
    render(<CrystalBall rows={rows} />);
    const link = screen.getByTestId('crystal-link-cusp1m');
    expect(link).toHaveAttribute('href', 'https://www.youtube.com/watch?v=cusp1m');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('frames each ETA as an honest RANGE, never a single exact date', () => {
    render(<CrystalBall rows={rows} />);
    // The "≈" + a two-ended band is the whole guardrail — assert ranges, in coarsening units.
    expect(screen.getByTestId('crystal-eta-cusp1m')).toHaveTextContent('T‑minus ≈ 1–3 days');
    expect(screen.getByTestId('crystal-eta-road5m')).toHaveTextContent('T‑minus ≈ 3–6 weeks');
    expect(screen.getByTestId('crystal-eta-road10m')).toHaveTextContent('T‑minus ≈ 3–5 months');
  });

  it('renders a forward-looking "Road to …" goal for each milestone', () => {
    render(<CrystalBall rows={rows} />);
    expect(screen.getByText('Road to 1M')).toBeInTheDocument();
    expect(screen.getByText('Road to 5M')).toBeInTheDocument();
    expect(screen.getByText('Road to 10M')).toBeInTheDocument();
  });

  it('draws a progress ring with the percent toward the goal for each row', () => {
    render(<CrystalBall rows={rows} />);
    expect(screen.getByTestId('crystal-ring-cusp1m')).toBeInTheDocument();
    // The ring is labelled with how far along it is, for screen readers (no raw geometry leaks).
    expect(screen.getByTestId('crystal-ring-cusp1m')).toHaveAttribute(
      'aria-label',
      expect.stringContaining('99%'),
    );
  });

  it('states the truthful-data footnote (an estimate / range, not a promise)', () => {
    render(<CrystalBall rows={rows} />);
    expect(screen.getByTestId('crystal-ball-footnote')).toHaveTextContent(
      /estimated .* recent view trend .* range, never an exact date/i,
    );
  });

  it('never uses live-ticking / "right now" framing in its copy', () => {
    render(<CrystalBall rows={rows} />);
    expect(screen.queryByText(/right now/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/ticking/i)).not.toBeInTheDocument();
  });

  it('surfaces the snapshot compute time as provenance when provided', () => {
    render(<CrystalBall rows={rows} computedAt="2026-06-21T05:30:00Z" />);
    expect(screen.getByTestId('crystal-ball-as-of')).toBeInTheDocument();
  });
});

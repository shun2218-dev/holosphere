import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { videoRef } from '@/domain/view/refs';

import { NowRising, type NowRisingRow } from './NowRising';

const rows: NowRisingRow[] = [
  {
    rank: 1,
    video: videoRef('small1', 'small channel breakout'),
    talent: { id: 'tiny', name: 'Tiny Oshi', color: '#ff5fa2' },
    viewsPerDay: 50,
    spark: [100, 200, 400],
  },
  {
    rank: 2,
    video: videoRef('big1', 'megastar routine day'),
    talent: { id: 'mega', name: 'Mega Oshi', color: '#5f8cff' },
    viewsPerDay: 11000,
    spark: [900000, 911000],
  },
  {
    rank: 3,
    video: videoRef('lone1', 'single-point stream'),
    talent: { id: 'tiny', name: 'Tiny Oshi', color: '#ff5fa2' },
    viewsPerDay: 80,
    spark: [500], // < 2 known points → no drawable sparkline
  },
];

describe('<NowRising />', () => {
  it('renders the empty state when there are no rows', () => {
    render(<NowRising rows={[]} />);
    expect(screen.getByTestId('now-rising-empty')).toBeInTheDocument();
  });

  it('links each title to its YouTube watch page in a new tab', () => {
    render(<NowRising rows={rows} />);
    const link = screen.getByTestId('now-rising-link-small1');
    expect(link).toHaveAttribute('href', 'https://www.youtube.com/watch?v=small1');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('is no-shaming: a tiny channel can outrank a megastar despite a far lower rate', () => {
    render(<NowRising rows={rows} />);
    const order = screen.getAllByTestId(/^now-rising-link-/).map((el) => el.getAttribute('href'));
    // The 50-views/day breakout is listed above the 11K-views/day routine day.
    expect(order[0]).toContain('small1');
    expect(order[1]).toContain('big1');
    expect(screen.getByText(/50 views\/day/)).toBeInTheDocument();
    expect(screen.getByText(/11K views\/day/)).toBeInTheDocument();
  });

  it('shows the talent name and the honest "over the last 24h" framing (no live counter)', () => {
    render(<NowRising rows={rows} />);
    expect(screen.getAllByText('Tiny Oshi').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText('rising over the last 24h').length).toBe(rows.length);
    expect(screen.getByTestId('now-rising-footnote')).toHaveTextContent(/any oshi can rise/i);
  });

  it('draws a sparkline only when there are at least two known points', () => {
    render(<NowRising rows={rows} />);
    expect(screen.getByTestId('now-rising-spark-small1')).toBeInTheDocument();
    expect(screen.queryByTestId('now-rising-spark-lone1')).not.toBeInTheDocument();
  });

  it('surfaces the snapshot compute time as provenance when provided', () => {
    render(<NowRising rows={rows} computedAt="2026-06-17T05:30:00Z" />);
    expect(screen.getByTestId('now-rising-as-of')).toBeInTheDocument();
  });
});

describe('<NowRising /> object navigation', () => {
  it('links each talent to their own page', () => {
    const linked: NowRisingRow[] = rows.map((r) => ({
      ...r,
      talent: { ...r.talent, href: `/ja/talents/${r.talent.id}` },
    }));
    render(<NowRising rows={linked} />);
    // The same talent legitimately appears in more than one row.
    for (const link of screen.getAllByRole('link', { name: 'Tiny Oshi' })) {
      expect(link).toHaveAttribute('href', '/ja/talents/tiny');
    }
    expect(screen.getByRole('link', { name: 'Mega Oshi' })).toHaveAttribute(
      'href',
      '/ja/talents/mega',
    );
  });

  it('still renders the talent as text when no href is supplied', () => {
    render(<NowRising rows={rows} />);
    expect(screen.queryByRole('link', { name: 'Tiny Oshi' })).not.toBeInTheDocument();
    expect(screen.getAllByText('Tiny Oshi').length).toBeGreaterThan(0);
  });
});

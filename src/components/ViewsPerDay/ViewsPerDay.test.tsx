import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { FandomPulsePoint } from '@/domain/analytics';
import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';

import { ViewsPerDay } from './ViewsPerDay';

const point = (capturedAt: string, viewsPerDay: number): FandomPulsePoint => ({
  capturedAt,
  viewsPerDay,
  likesPerDay: null,
  commentsPerDay: null,
  contributors: 1,
});

const renderIt = (points: FandomPulsePoint[]) =>
  render(<ViewsPerDay points={points} labels={ja.activity.pulse} locale="ja" />);

describe('<ViewsPerDay />', () => {
  it('compares with a reading about a week before', () => {
    renderIt([
      point('2026-11-26T21:00:00Z', 20_000_000),
      point('2026-12-03T21:00:00Z', 21_000_000),
    ]);
    expect(screen.getByTestId('views-per-day-headline')).toHaveTextContent(
      'ホロライブ全体で1日あたり2,100万回。1週間前より5%多い',
    );
  });

  it('says about the same when the change rounds to 0%', () => {
    renderIt([point('2026-11-26T21:00:00Z', 1_000_000), point('2026-12-03T21:00:00Z', 1_001_000)]);
    expect(screen.getByTestId('views-per-day-headline')).toHaveTextContent('1週間前とほぼ同じ');
  });

  it('makes no comparison without a reading about a week before', () => {
    renderIt([point('2026-12-01T21:00:00Z', 1_000_000), point('2026-12-03T21:00:00Z', 2_000_000)]);
    expect(screen.getByTestId('views-per-day-headline')).not.toHaveTextContent('1週間前');
  });

  it('draws one bar per reading on a time axis, with the readings’ own span and count', () => {
    renderIt([
      point('2026-11-20T09:00:00Z', 1),
      point('2026-11-20T21:00:00Z', 2),
      point('2026-11-21T09:00:00Z', 1),
      point('2026-12-03T21:00:00Z', 4),
    ]);
    const bars = screen.getAllByTestId('views-per-day-bar');
    expect(bars).toHaveLength(4);
    expect(bars[3].style.height).toBe('100%');
    expect(bars[0].style.height).toBe('25%');
    expect(bars[0].style.left).toBe('0%');
    // Placed by time: the last is far from the third, not one step along.
    expect(Number.parseFloat(bars[3].style.left)).toBeGreaterThan(90);
    expect(screen.getByTestId('views-per-day-gap')).toBeInTheDocument();
    // In Japan time: 11/20 18:00 and 12/4 06:00.
    expect(screen.getByTestId('views-per-day-bars')).toHaveAttribute(
      'aria-label',
      expect.stringContaining('11月20日から12月4日まで'),
    );
    const caption = screen.getByTestId('views-per-day-caption');
    expect(caption).toHaveTextContent('11月20日から12月4日までの4回の記録。');
    expect(caption).toHaveTextContent('点線は、記録がない期間です。');
  });

  it('never calls the other half of the day a week before', () => {
    const halves = Array.from({ length: 14 }, (_, i) =>
      point(
        new Date(Date.UTC(2026, 11, 3, 12) - (13 - i) * 12 * 3_600_000).toISOString(),
        i % 2 ? 30e6 : 20e6,
      ),
    );
    renderIt(halves);
    expect(screen.getByTestId('views-per-day-headline')).not.toHaveTextContent('1週間前');
  });

  it('names one reading in the singular, in the chart’s label too (#362)', () => {
    render(
      <ViewsPerDay
        points={[point('2026-12-03T21:00:00Z', 1_000_000)]}
        labels={en.activity.pulse}
        locale="en"
      />,
    );
    const label = screen.getByTestId('views-per-day-bars').getAttribute('aria-label') ?? '';
    expect(label).toMatch(/^Daily view gain at one reading, on /);
    expect(label).not.toMatch(/readings/);
  });

  it('says so when there are no readings', () => {
    renderIt([]);
    expect(screen.getByTestId('views-per-day-empty')).toBeInTheDocument();
  });
});

import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { FandomPulsePoint } from '@/domain/analytics';
import ja from '@/i18n/dictionaries/ja.json';

import { FandomPulse } from './FandomPulse';

const point = (capturedAt: string, viewsPerDay: number): FandomPulsePoint => ({
  capturedAt,
  viewsPerDay,
  likesPerDay: null,
  commentsPerDay: null,
  contributors: 1,
});

const renderIt = (points: FandomPulsePoint[]) =>
  render(<FandomPulse points={points} labels={ja.activity.pulse} locale="ja" />);

describe('<FandomPulse />', () => {
  it('compares with a reading about a week before', () => {
    renderIt([
      point('2026-11-26T21:00:00Z', 20_000_000),
      point('2026-12-03T21:00:00Z', 21_000_000),
    ]);
    expect(screen.getByTestId('fandom-pulse-headline')).toHaveTextContent(
      'ホロライブ全体で1日あたり 2,100万回。1週間前より 5% 多い',
    );
  });

  it('says about the same when the change rounds to 0%', () => {
    renderIt([point('2026-11-26T21:00:00Z', 1_000_000), point('2026-12-03T21:00:00Z', 1_001_000)]);
    expect(screen.getByTestId('fandom-pulse-headline')).toHaveTextContent('1週間前とほぼ同じ');
  });

  it('makes no comparison without a reading about a week before', () => {
    renderIt([point('2026-12-01T21:00:00Z', 1_000_000), point('2026-12-03T21:00:00Z', 2_000_000)]);
    expect(screen.getByTestId('fandom-pulse-headline')).not.toHaveTextContent('1週間前');
  });

  it('draws one bar per reading, labelled with the readings’ own dates', () => {
    renderIt([
      point('2026-11-30T09:00:00Z', 1),
      point('2026-11-30T21:00:00Z', 2),
      point('2026-12-03T21:00:00Z', 4),
    ]);
    const bars = screen.getByTestId('fandom-pulse-bars');
    expect(bars.children).toHaveLength(3);
    // In Japan time: 11/30 18:00 and 12/4 06:00.
    expect(bars).toHaveAttribute('aria-label', expect.stringContaining('11月30日から12月4日まで'));
    expect((bars.children[2] as HTMLElement).style.height).toBe('100%');
    expect((bars.children[0] as HTMLElement).style.height).toBe('25%');
  });

  it('says so when there are no readings', () => {
    renderIt([]);
    expect(screen.getByTestId('fandom-pulse-empty')).toBeInTheDocument();
  });
});

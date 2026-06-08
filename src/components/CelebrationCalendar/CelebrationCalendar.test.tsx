import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { Talent } from '@/domain/types';

import { CelebrationCalendar } from './CelebrationCalendar';

const talent = (id: string, debutDate: string, birthday: string | null): Talent => ({
  id,
  name: id,
  generation: 'gen1',
  debutDate,
  birthday,
  color: '#ffffff',
});

describe('<CelebrationCalendar />', () => {
  it('lists upcoming celebrations for a fixed reference date', () => {
    render(
      <CelebrationCalendar
        talents={[talent('a', '2020-06-10', '06-12')]}
        referenceDate="2026-06-10"
        horizonDays={30}
      />,
    );
    // Debut anniversary is today (0 days); birthday is in 2 days.
    expect(screen.getByTestId('celebration-a-debut-anniversary')).toBeInTheDocument();
    expect(screen.getByTestId('celebration-a-birthday')).toBeInTheDocument();
  });

  it('shows the empty state when nothing falls in the horizon', () => {
    render(
      <CelebrationCalendar
        talents={[talent('a', '2020-01-01', '01-01')]}
        referenceDate="2026-06-10"
        horizonDays={7}
      />,
    );
    expect(screen.getByTestId('calendar-empty')).toBeInTheDocument();
  });
});

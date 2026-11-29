import { fireEvent, render, screen } from '@testing-library/react';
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

  const colorsIn = (container: HTMLElement) =>
    Array.from(container.querySelectorAll('[style*="background-color"]'), (el) =>
      el.getAttribute('style')?.replace(/.*background-color: ([^;]+);.*/, '$1'),
    );
  const linesIn = (container: HTMLElement) =>
    Array.from(container.querySelectorAll('line[stroke-opacity]'), (el) =>
      el.getAttribute('stroke'),
    );

  it("keeps each talent's own colour, so they can be told apart", () => {
    const { container } = render(
      <CelebrationCalendar
        talents={[
          { ...talent('a', '2020-06-10', null), color: '#ff0000' },
          { ...talent('b', '2020-06-20', null), color: '#0000ff' },
        ]}
        referenceDate="2026-06-10"
      />,
    );
    // The marker, its tooltip and the list row.
    expect(colorsIn(container).sort()).toEqual([
      ...Array(3).fill('rgb(0, 0, 255)'),
      ...Array(3).fill('rgb(255, 0, 0)'),
    ]);
    expect(linesIn(container)).toEqual(['#ff0000', '#0000ff']);
  });

  it('puts every marker in `markerColor`, including in the details', () => {
    HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
      this.open = true;
    };
    const { container } = render(
      <CelebrationCalendar
        talents={[{ ...talent('a', '2020-06-10', null), color: '#2233fb' }]}
        referenceDate="2026-06-10"
        markerColor="var(--hs-accent)"
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'View details' }));
    expect(colorsIn(container)).toEqual(Array(4).fill('var(--hs-accent)'));
    expect(linesIn(container)).toEqual(['var(--hs-accent)']);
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

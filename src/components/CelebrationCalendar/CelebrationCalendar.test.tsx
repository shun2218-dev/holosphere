import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { Talent } from '@/domain/types';
import ja from '@/i18n/dictionaries/ja.json';

import { CelebrationCalendar } from './CelebrationCalendar';

const talent = (id: string, debutDate: string, birthday: string | null): Talent => ({
  id,
  name: id,
  generation: 'id_gen2',
  debutDate,
  birthday,
  color: '#D60E54',
});

const ROSTER = [
  talent('ollie', '2020-12-04', '10-13'),
  talent('anya', '2020-12-05', '03-12'),
  talent('shion', '2018-08-17', '12-08'),
  talent('ayame', '2018-09-03', '12-13'),
];

const renderAt = (talents: Talent[], referenceDate?: string) =>
  render(
    <CelebrationCalendar
      talents={talents}
      pictures={{}}
      referenceDate={referenceDate}
      labels={ja.activity.celebrations}
      locale="ja"
    />,
  );

describe('<CelebrationCalendar />', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('counts today in Japan: at 02:00 JST on 12/4, 12/4 is today, not tomorrow (#419)', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-03T17:00:00Z'));
    renderAt(ROSTER);
    const lead = screen.getByTestId('celebration-lead-ollie');
    expect(lead).toHaveTextContent('今日・12月4日');
    expect(lead).toHaveTextContent('デビュー6周年');
    expect(screen.getByTestId('celebration-row-anya')).toHaveTextContent('12月5日・明日');
  });

  it('shows everyone celebrated today large', () => {
    renderAt([...ROSTER, talent('kobo', '2022-03-27', '12-04')], '2026-12-04');
    expect(screen.getByTestId('celebration-lead-ollie')).toBeInTheDocument();
    expect(screen.getByTestId('celebration-lead-kobo')).toHaveTextContent('誕生日');
  });

  it('leads with the next one when nobody is celebrated today', () => {
    renderAt(ROSTER.slice(1), '2026-12-04');
    expect(screen.getByTestId('celebration-lead-anya')).toHaveTextContent('次は・12月5日・明日');
    expect(screen.getByTestId('celebration-row-shion')).toHaveTextContent('12月8日・火');
  });

  it('keeps the rest of the month behind a button', () => {
    renderAt(ROSTER, '2026-12-04');
    expect(screen.queryByTestId('celebration-row-ayame')).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('celebration-show-later'));
    expect(screen.getByTestId('celebration-row-ayame')).toHaveTextContent('12月13日・日');
    expect(screen.queryByTestId('celebration-show-later')).not.toBeInTheDocument();
  });

  it('links every name to the talent page, in a readable form of their colour', () => {
    renderAt(ROSTER, '2026-12-04');
    const link = screen.getByTestId('celebration-lead-ollie').querySelector('a');
    expect(link).toHaveAttribute('href', '/ja/talents/ollie');
    const name = screen.getByText('ollie');
    // Lightened until readable on the page (`talentNameColor`), never the raw colour.
    expect(name.style.color).not.toBe('');
    expect(name.style.color).not.toBe('rgb(214, 14, 84)');
  });

  it('says so when nothing falls in the next 30 days', () => {
    renderAt([], '2026-12-04');
    expect(screen.getByTestId('celebration-empty')).toHaveTextContent(
      ja.activity.celebrations.empty,
    );
  });
});

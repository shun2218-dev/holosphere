import { fireEvent, render, screen } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { Talent } from '@/domain/types';
import en from '@/i18n/dictionaries/en.json';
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

  describe('the viewer’s time on /en (#431)', () => {
    const renderEn = (timeZone: string | null) =>
      render(
        <CelebrationCalendar
          talents={ROSTER}
          pictures={{}}
          referenceDate="2026-12-04"
          labels={en.activity.celebrations}
          locale="en"
          timeZone={timeZone}
        />,
      );
    // 4 December 2026: New York is on EST, 14 hours behind Japan.
    const atDecember4 = () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date('2026-12-04T00:00:00Z'));
    };

    it('keeps the dates in Japan and adds when each day starts in New York', () => {
      atDecember4();
      renderEn('America/New_York');
      expect(screen.getByTestId('celebration-zone-note')).toHaveTextContent(
        'Dates are in Japan (JST). Your time: New York (EST), 14 hours behind Japan.',
      );
      expect(screen.getByTestId('celebration-lead-ollie')).toHaveTextContent(
        'Today in Japan · Fri, Dec 4',
      );
      expect(screen.getByTestId('celebration-lead-local-ollie')).toHaveTextContent(
        /^Your time: Thu 10:00\sAM – Fri 10:00\sAM$/,
      );
      expect(screen.getByTestId('celebration-row-anya')).toHaveTextContent('Sat, Dec 5 · Tomorrow');
      expect(screen.getByTestId('celebration-row-local-anya')).toHaveTextContent(
        /^starts Fri 10\sAM your time$/,
      );
      expect(screen.getByTestId('celebration-row-shion')).toHaveTextContent('Tue, Dec 8');
    });

    it('uses each day’s own offset across a daylight saving change', () => {
      // 30 October 2026: New York is on EDT (13 hours behind); EST from 1 November.
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date('2026-10-30T00:00:00Z'));
      render(
        <CelebrationCalendar
          talents={[
            talent('before', '2020-10-31', null),
            talent('after', '2020-11-02', null),
            talent('lead', '2020-10-30', null),
          ]}
          pictures={{}}
          referenceDate="2026-10-30"
          labels={en.activity.celebrations}
          locale="en"
          timeZone="America/New_York"
        />,
      );
      expect(screen.getByTestId('celebration-zone')).toHaveTextContent('13 hours behind Japan.');
      expect(screen.getByTestId('celebration-row-local-before')).toHaveTextContent(
        /^starts Fri 11\sAM your time$/,
      );
      expect(screen.getByTestId('celebration-row-local-after')).toHaveTextContent(
        /^starts Sun 10\sAM your time$/,
      );
    });

    it('puts the viewer’s time on its own line on a phone', () => {
      atDecember4();
      renderEn('America/New_York');
      expect(screen.getByTestId('celebration-row-local-phone-anya')).toHaveTextContent(
        /^starts Fri 10\sAM your time$/,
      );
    });

    it('writes half hours', () => {
      atDecember4();
      renderEn('Asia/Kolkata');
      expect(screen.getByTestId('celebration-zone')).toHaveTextContent(
        'Your time: Kolkata (GMT+5:30), 3.5 hours behind Japan.',
      );
      expect(screen.getByTestId('celebration-row-local-anya')).toHaveTextContent(
        /^starts Fri 8:30\sPM your time$/,
      );
    });

    it('says ahead for a zone ahead of Japan, and one hour in the singular', () => {
      atDecember4();
      renderEn('Australia/Brisbane');
      expect(screen.getByTestId('celebration-zone')).toHaveTextContent(
        'Your time: Brisbane (GMT+10), 1 hour ahead of Japan.',
      );
    });

    it('adds nothing for a viewer on Japan’s clock, with room only under the head script’s mark', () => {
      renderEn('Asia/Tokyo');
      // The note is there only for a viewer with another clock (#449 review).
      const note = screen.getByTestId('celebration-zone-note');
      expect(note).toHaveClass('hidden', 'viewer-other:block');
      expect(screen.getByTestId('celebration-zone')).toBeEmptyDOMElement();
      const lead = screen.getByTestId('celebration-lead-local-ollie');
      expect(lead).toBeEmptyDOMElement();
      expect(lead).toHaveClass('hidden', 'viewer-other:block', 'viewer-other:min-h-[2lh]');
      expect(screen.getByTestId('celebration-row-local-phone-anya')).toHaveClass(
        'hidden',
        'max-md:viewer-other:block',
      );
      expect(screen.queryByTestId('celebration-row-local-anya')).not.toBeInTheDocument();
    });

    it('is Japan time only in the server’s HTML', () => {
      const html = renderToString(
        <CelebrationCalendar
          talents={ROSTER}
          pictures={{}}
          referenceDate="2026-12-04"
          labels={en.activity.celebrations}
          locale="en"
        />,
      );
      expect(html).toContain('Dates are in Japan (JST).');
      expect(html).not.toMatch(/your time/i);
    });

    it('never shows it on /ja', () => {
      render(
        <CelebrationCalendar
          talents={ROSTER}
          pictures={{}}
          referenceDate="2026-12-04"
          labels={ja.activity.celebrations}
          locale="ja"
          timeZone="America/New_York"
        />,
      );
      expect(screen.queryByTestId('celebration-zone-note')).not.toBeInTheDocument();
      expect(screen.queryByTestId('celebration-lead-local-ollie')).not.toBeInTheDocument();
      expect(screen.getByTestId('celebration-row-anya')).toHaveTextContent('12月5日・明日');
    });
  });

  it('says so when nothing falls in the next 30 days', () => {
    renderAt([], '2026-12-04');
    expect(screen.getByTestId('celebration-empty')).toHaveTextContent(
      ja.activity.celebrations.empty,
    );
  });
});

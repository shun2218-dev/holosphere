import { render, screen } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

import en from '@/i18n/dictionaries/en.json';

import { CelebrationLocalTime } from './CelebrationLocalTime';

const TEMPLATE = en.talent.frame.celebration.local;

const renderAt = (timeZone: string | null, date = '2027-01-12', locale: 'en' | 'ja' = 'en') =>
  render(
    <CelebrationLocalTime date={date} template={TEMPLATE} locale={locale} timeZone={timeZone} />,
  );

describe('<CelebrationLocalTime /> (#431)', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('says when that day in Japan starts in New York', () => {
    renderAt('America/New_York');
    expect(screen.getByTestId('talent-celebration-local')).toHaveTextContent(
      /^That day starts Monday, January 11, 10:00\sAM your time \(New York\)\.$/,
    );
  });

  it('for a zone ahead of Japan, the same day, later', () => {
    // Auckland in January (NZDT, UTC+13): 4 hours ahead of Japan.
    renderAt('Pacific/Auckland');
    expect(screen.getByTestId('talent-celebration-local')).toHaveTextContent(
      /^That day starts Tuesday, January 12, 4:00\sAM your time \(Auckland\)\.$/,
    );
  });

  it('uses the offset on that day, across daylight saving time', () => {
    // Today (December) New York is on EST, but 12 July is in EDT: 13 hours behind.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-04T00:00:00Z'));
    renderAt('America/New_York', '2027-07-12');
    expect(screen.getByTestId('talent-celebration-local')).toHaveTextContent(
      /starts Sunday, July 11, 11:00\sAM your time/,
    );
  });

  it('is empty on Japan’s clock, with room only under the head script’s mark', () => {
    renderAt('Asia/Tokyo');
    const line = screen.getByTestId('talent-celebration-local');
    expect(line).toBeEmptyDOMElement();
    expect(line).toHaveClass('viewer-other:min-h-[2lh]');
    expect(line).not.toHaveClass('min-h-[2lh]');
  });

  it('is empty in the server’s HTML', () => {
    const html = renderToString(
      <CelebrationLocalTime date="2027-01-12" template={TEMPLATE} locale="en" />,
    );
    expect(html).not.toContain('your time');
  });

  it('is nothing on /ja', () => {
    renderAt('America/New_York', '2027-01-12', 'ja');
    expect(screen.queryByTestId('talent-celebration-local')).not.toBeInTheDocument();
  });
});

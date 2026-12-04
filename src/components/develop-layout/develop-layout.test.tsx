import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { render } from '@testing-library/react';
import type { ReactElement } from 'react';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ActivityHeatmap } from '@/components/ActivityHeatmap/ActivityHeatmap';
import { CelebrationCalendar } from '@/components/CelebrationCalendar/CelebrationCalendar';
import { CelebrationLocalTime } from '@/components/TalentHero/CelebrationLocalTime';
import { TalentHero } from '@/components/TalentHero/TalentHero';
import type { Locale } from '@/i18n/config';
import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';

import {
  CALENDAR_DATE,
  CALENDAR_TALENTS,
  HERO_CASE,
  HERO_CELEBRATION_DATE,
  heatmapCase,
} from './cases';
import { linesOf, skeletonOfHtml, skeletonWithoutMark } from './skeleton';

/**
 * #449 review: a viewer on Japan's clock and a viewer without JavaScript get exactly
 * the layout from before #431, on /en and /ja. The `*.develop.txt` files are the layout
 * the components drew on develop (7638cfb) for the same data in `cases.ts`: tags,
 * classes and inline styles, without the words (the words changed on purpose in #431).
 *
 * What #431 adds for a viewer on another clock is hidden until the head script marks
 * `<html data-viewer-zone="other">`, so it is left out here (`skeletonWithoutMark`).
 */
const develop = (name: string) =>
  readFileSync(join(__dirname, `${name}.develop.txt`), 'utf8')
    .trimEnd()
    .split('\n');

type Draw = (timeZone?: string | null) => ReactElement;

const heatmap =
  (locale: Locale): Draw =>
  (timeZone) => (
    <ActivityHeatmap
      heatmap={heatmapCase()}
      computedAt={null}
      labels={(locale === 'en' ? en : ja).activity.heatmap}
      locale={locale}
      timeZone={timeZone}
    />
  );

const calendar =
  (locale: Locale): Draw =>
  (timeZone) => (
    <CelebrationCalendar
      talents={CALENDAR_TALENTS}
      pictures={{}}
      referenceDate={CALENDAR_DATE}
      labels={(locale === 'en' ? en : ja).activity.celebrations}
      locale={locale}
      timeZone={timeZone}
    />
  );

const hero: Draw = (timeZone) => (
  <TalentHero
    {...HERO_CASE}
    celebrationLocal={
      <CelebrationLocalTime
        date={HERO_CELEBRATION_DATE}
        template={en.talent.frame.celebration.local}
        locale="en"
        timeZone={timeZone}
      />
    }
  />
);

const CASES: Record<string, Draw> = {
  'heatmap.en': heatmap('en'),
  'calendar.en': calendar('en'),
  'hero.en': hero,
  'heatmap.ja': heatmap('ja'),
  'calendar.ja': calendar('ja'),
};

describe('the layout for a viewer on Japan’s clock or without JavaScript', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-04T00:00:00Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  for (const [name, draw] of Object.entries(CASES)) {
    it(`${name}: is develop’s without JavaScript (the server’s HTML)`, () => {
      const html = renderToString(draw());
      expect(linesOf(skeletonOfHtml(html, skeletonWithoutMark))).toEqual(develop(name));
    });

    it(`${name}: is develop’s for a viewer in Tokyo`, () => {
      const { container } = render(draw('Asia/Tokyo'));
      expect(linesOf(skeletonWithoutMark(container))).toEqual(develop(name));
    });
  }

  it('is develop’s on /ja for a viewer in New York too', () => {
    for (const name of ['heatmap.ja', 'calendar.ja']) {
      const { container, unmount } = render(CASES[name]('America/New_York'));
      expect(linesOf(skeletonWithoutMark(container))).toEqual(develop(name));
      unmount();
    }
  });

  it('is not develop’s on /en for a viewer in New York (so the check can fail)', () => {
    for (const name of ['heatmap.en', 'calendar.en', 'hero.en']) {
      const { container, unmount } = render(CASES[name]('America/New_York'));
      expect(linesOf(skeletonWithoutMark(container))).not.toEqual(develop(name));
      unmount();
    }
  });
});

import { render } from '@testing-library/react';
import type { ReactElement } from 'react';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ActivityHeatmap } from '@/components/ActivityHeatmap/ActivityHeatmap';
import { CelebrationCalendar } from '@/components/CelebrationCalendar/CelebrationCalendar';
import { CelebrationLocalTime } from '@/components/TalentHero/CelebrationLocalTime';
import { TalentHero } from '@/components/TalentHero/TalentHero';
import { buildActivityHeatmap, type ActivityHeatmap as HeatmapData } from '@/domain/heatmap';
import type { Talent } from '@/domain/types';
import type { Locale } from '@/i18n/config';
import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';

/**
 * #449 review: a viewer on Japan's clock gets the same layout as the server's HTML,
 * which is what a viewer without JavaScript sees. The head script doesn't mark
 * `<html data-viewer-zone>` for either, so what #431 adds for a viewer on another
 * clock stays hidden for both.
 *
 * The layout is each element's tag, classes and inline style, nested; the words are
 * left out.
 */

/** The inline style as the browser reads it, however the HTML wrote it. */
const styleOf = (element: Element) =>
  element instanceof HTMLElement || element instanceof SVGElement ? element.style.cssText : '';

/** One line per element, indented by depth: `div.gap-3.grid {style}`. */
function layoutOf(root: Element, depth = 0): string[] {
  return [...root.children].flatMap((element) => {
    const style = styleOf(element);
    const line = [element.tagName.toLowerCase(), ...[...element.classList].sort()].join('.');
    return [
      `${' '.repeat(depth)}${line}${style ? ` {${style}}` : ''}`,
      ...layoutOf(element, depth + 1),
    ];
  });
}

/** The layout of the server's HTML, read as the browser would. */
function serverLayout(element: ReactElement): string[] {
  const root = document.createElement('div');
  root.innerHTML = renderToString(element);
  // React writes the pictures' preload `<link>`s first; a page has them in `<head>`.
  for (const link of root.querySelectorAll(':scope > link')) link.remove();
  return layoutOf(root);
}

/** Busiest on Saturday at 22:00, with a second peak at 13:00. */
function heatmapData(): HeatmapData {
  const heatmap = buildActivityHeatmap([]);
  for (const cell of heatmap.cells) {
    cell.streamCount =
      cell.weekday === 5 && cell.hour === 22 ? 15 : cell.hour === 13 ? 4 : cell.hour % 3;
  }
  heatmap.maxStreamCount = Math.max(...heatmap.cells.map((cell) => cell.streamCount));
  return heatmap;
}

const talent = (id: string, debutDate: string, birthday: string | null): Talent => ({
  id,
  name: id,
  generation: 'id_gen2',
  debutDate,
  birthday,
  color: '#D60E54',
});

/** One celebrated today (4 December 2026), one tomorrow, two later in the month. */
const TALENTS = [
  talent('ollie', '2020-12-04', '10-13'),
  talent('anya', '2020-12-05', '03-12'),
  talent('shion', '2018-08-17', '12-08'),
  talent('ayame', '2018-09-03', '12-13'),
];

type Draw = (timeZone?: string | null) => ReactElement;

const heatmap =
  (locale: Locale): Draw =>
  (timeZone) => (
    <ActivityHeatmap
      heatmap={heatmapData()}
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
      talents={TALENTS}
      pictures={{}}
      referenceDate="2026-12-04"
      labels={(locale === 'en' ? en : ja).activity.celebrations}
      locale={locale}
      timeZone={timeZone}
    />
  );

const hero: Draw = (timeZone) => (
  <TalentHero
    name="Sakura Miko"
    intro={[
      { text: 'Sakura Miko is a member of hololive JP’s Gen 0 who debuted on August 1, 2018.' },
    ]}
    penlight="Official penlight: Light pink (hololive 7th fes.)"
    celebration="Next celebration: Birthday, Mar 5 in Japan (in 90 days)"
    celebrationLocal={
      <CelebrationLocalTime
        date="2027-03-05"
        template={en.talent.frame.celebration.local}
        locale="en"
        timeZone={timeZone}
      />
    }
    back={{ label: 'Back to all talents', href: '/en/talents', navLabel: 'Breadcrumb' }}
    songs={{ label: 'See her songs', href: '/en/talents/miko/music' }}
    art={[
      { videoId: 'XZvQ8YB01UM', vertical: true },
      { videoId: 'wye1FZ0Dp0s', vertical: true },
    ]}
  />
);

const CASES: Record<string, Draw> = {
  'heatmap on /en': heatmap('en'),
  'calendar on /en': calendar('en'),
  'talent hero on /en': hero,
  'heatmap on /ja': heatmap('ja'),
  'calendar on /ja': calendar('ja'),
};

describe('the layout for a viewer on Japan’s clock', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-04T00:00:00Z'));
    document.documentElement.removeAttribute('data-viewer-zone');
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  for (const [name, draw] of Object.entries(CASES)) {
    it(`${name}: is the server’s HTML, as a viewer without JavaScript sees it`, () => {
      const { container } = render(draw('Asia/Tokyo'));
      expect(layoutOf(container)).toEqual(serverLayout(draw()));
    });
  }

  it('differs on /en for a viewer in New York (so the check can fail)', () => {
    for (const name of ['heatmap on /en', 'calendar on /en', 'talent hero on /en']) {
      const { container, unmount } = render(CASES[name]('America/New_York'));
      expect(layoutOf(container)).not.toEqual(serverLayout(CASES[name]()));
      unmount();
    }
  });

  it('is the server’s HTML on /ja for a viewer in New York too', () => {
    for (const name of ['heatmap on /ja', 'calendar on /ja']) {
      const { container, unmount } = render(CASES[name]('America/New_York'));
      expect(layoutOf(container)).toEqual(serverLayout(CASES[name]()));
      unmount();
    }
  });
});

'use client';

import { japanDayStart } from '@/domain/viewer-time';
import { useViewerZone } from '@/hooks/useViewerZone';
import type { Locale } from '@/i18n/config';
import { cn } from '@/utils/cn';
import { fillTemplate } from '@/utils/template';

export interface CelebrationLocalTimeProps {
  /** The day it is celebrated in Japan, `YYYY-MM-DD`. */
  date: string;
  /** "That day starts {date}, {time} your time ({city})." */
  template: string;
  locale: Locale;
  /** For stories and tests: the viewer's time zone instead of the browser's (null for none). */
  timeZone?: string | null;
}

/**
 * The talent page's next celebration on the viewer's clock (#431): when that day in
 * Japan starts for them. English site only. The page's HTML keeps the line's height
 * empty, and the browser fills it in, so the cached page stays in Japan time and the
 * page doesn't move. Nothing for a viewer whose clock reads the same as Japan's.
 */
export function CelebrationLocalTime({
  date,
  template,
  locale,
  timeZone,
}: CelebrationLocalTimeProps) {
  const zone = useViewerZone(locale, timeZone);
  if (locale !== 'en') return null;
  const start = japanDayStart(date);
  return (
    <span
      // Room only for a viewer with another clock: the head script's attribute before
      // hydration, the zone after. Kept once filled, so nothing moves.
      className={cn(
        'text-accent',
        zone
          ? 'block min-h-[2lh] md:min-h-[1lh]'
          : 'hidden viewer-other:block viewer-other:min-h-[2lh] md:viewer-other:min-h-[1lh]',
      )}
      data-testid="talent-celebration-local"
    >
      {zone
        ? fillTemplate(template, {
            date: new Intl.DateTimeFormat(locale, {
              weekday: 'long',
              month: 'long',
              day: 'numeric',
              timeZone: zone.timeZone,
            }).format(start),
            time: new Intl.DateTimeFormat(locale, {
              hour: 'numeric',
              minute: '2-digit',
              timeZone: zone.timeZone,
            }).format(start),
            city: zone.city,
          })
        : null}
    </span>
  );
}

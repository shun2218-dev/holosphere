'use client';

import Link from 'next/link';
import { useEffect, useId, useState } from 'react';

import { TalentAvatar, type TalentAvatarProps } from '@/components/TalentAvatar/TalentAvatar';
import { MORE_BUTTON, SECTION_HEADING } from '@/components/ui/type-scale';
import type { CelebrationTalent } from '@/domain/talent/calendar';
import { type CelebrationEntry, planCelebrationWeek } from '@/domain/talent/celebration-week';
import { japanToday } from '@/domain/talent/next-celebration';
import { talentNameColor } from '@/domain/talent/talent-theme';
import { talentPath } from '@/domain/talent/talent-url';
import {
  hasMinutesAt,
  hoursApart,
  japanDayEnd,
  japanDayStart,
  type ViewerZone,
  zoneLabel,
} from '@/domain/viewer-time';
import { useViewerZone } from '@/hooks/useViewerZone';
import type { Locale } from '@/i18n/config';
import type { Dictionary } from '@/i18n/types';
import { cn } from '@/utils/cn';
import { fillNodes } from '@/utils/fill-nodes';
import { fillTemplate } from '@/utils/template';

export type CelebrationLabels = Dictionary['activity']['celebrations'];

export interface CelebrationCalendarProps {
  /**
   * The roster, with names in the page's language: only the fields a celebration
   * needs, as everything passed here is sent to the browser.
   */
  talents: readonly CelebrationTalent[];
  /** Each talent's `/talents` picture, by id. A talent without one gets their colour. */
  pictures: Readonly<Record<string, TalentAvatarProps['picture']>>;
  /**
   * Today in Japan, `YYYY-MM-DD`. The activity view passes it from the request, so the
   * section is in the first HTML and the page doesn't move when it appears. Left out,
   * it is read in the browser after the page loads.
   */
  referenceDate?: string;
  labels: CelebrationLabels;
  locale: Locale;
  /**
   * For stories and tests: the viewer's time zone instead of the browser's (null for
   * none). Only the English site shows the viewer's time (#431).
   */
  timeZone?: string | null;
  className?: string;
}

/** "12月4日" / "Dec 4", for a `YYYY-MM-DD` date. */
function formatDate(date: string, locale: Locale): string {
  return new Intl.DateTimeFormat(locale, {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${date}T00:00:00Z`));
}

/** "土" / "Sat". */
function formatWeekday(date: string, locale: Locale): string {
  return new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' }).format(
    new Date(`${date}T00:00:00Z`),
  );
}

/** English ordinal: 1st, 2nd, 3rd, 11th. */
function ordinalEn(n: number): string {
  const suffixes = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return `${n}${suffixes[(v - 20) % 10] ?? suffixes[v] ?? suffixes[0]}`;
}

/** 「誕生日」, 「デビュー6周年」, or both. */
function whatLabel(entry: CelebrationEntry, labels: CelebrationLabels, locale: Locale): string {
  const parts: string[] = [];
  if (entry.birthday) parts.push(labels.birthday);
  if (entry.anniversary !== null) {
    const n = locale === 'en' ? ordinalEn(entry.anniversary) : String(entry.anniversary);
    parts.push(fillTemplate(labels.anniversary, { n }));
  }
  return parts.join(labels.join);
}

/** 「12月5日・明日」, 「12月6日・土」; "Sat, Dec 5 · Tomorrow", "Sun, Dec 6". */
function rowDate(entry: CelebrationEntry, labels: CelebrationLabels, locale: Locale): string {
  return fillTemplate(entry.daysUntil === 1 ? labels.dateTomorrow : labels.dateWithDay, {
    date: formatDate(entry.date, locale),
    weekday: formatWeekday(entry.date, locale),
  });
}

/** 「今日・12月4日」, or 「次は・12月5日・明日」 when nobody is celebrated today. */
function leadDate(entry: CelebrationEntry, labels: CelebrationLabels, locale: Locale): string {
  const date = formatDate(entry.date, locale);
  const weekday = formatWeekday(entry.date, locale);
  if (entry.daysUntil === 0) return fillTemplate(labels.today, { date, weekday });
  const when =
    entry.daysUntil === 1
      ? labels.tomorrow
      : fillTemplate(labels.inDays, { days: entry.daysUntil });
  return fillTemplate(labels.next, { date, weekday, when });
}

/** "Thu 10:00 AM", or "Thu 10 AM" when `short`: a moment on the viewer's clock. */
function localMoment(at: Date, zone: ViewerZone, locale: Locale, short = false): string {
  return new Intl.DateTimeFormat(locale, {
    weekday: 'short',
    hour: 'numeric',
    // By the offset at that moment, not today's: Lord Howe moves by half an hour.
    minute: short && !hasMinutesAt(zone.timeZone, at) ? undefined : '2-digit',
    timeZone: zone.timeZone,
  }).format(at);
}

/** "Your time: New York (EST), 14 hours behind Japan." */
function zoneSentence(zone: ViewerZone, labels: CelebrationLabels, locale: Locale): string {
  const n = hoursApart(zone);
  const hours = fillTemplate(n === 1 ? labels.hourOne : labels.hourMany, {
    n: new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(n),
  });
  return fillTemplate(zone.minutesBehindJapan > 0 ? labels.zoneBehind : labels.zoneAhead, {
    zone: zoneLabel(zone),
    hours,
  });
}

const LINK =
  'group outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-4';

/**
 * 「今週のお祝い」 (#419): whoever is celebrated today, large, then the next seven
 * days as rows with their pictures, and the rest of the month behind a button.
 * When nobody is celebrated today, the next one leads.
 *
 * "Today" is the date in Japan (`japanToday`), not UTC: from midnight to 9am in Japan,
 * UTC is still on the day before. Every name links to the talent's page.
 */
export function CelebrationCalendar({
  talents,
  pictures,
  referenceDate,
  labels,
  locale,
  timeZone,
  className,
}: CelebrationCalendarProps) {
  const headingId = useId();
  // Null in the first HTML: dates are Japan's, and the viewer's time is added after load.
  const zone = useViewerZone(locale, timeZone);
  // The English site keeps room for the viewer's time, so the page doesn't move when
  // it appears.
  const reserve = locale === 'en';
  const [today, setToday] = useState<string | null>(referenceDate ?? null);
  const [showLater, setShowLater] = useState(false);

  useEffect(() => {
    setToday(referenceDate ?? japanToday(new Date()));
  }, [referenceDate]);

  const nameStyle = (entry: CelebrationEntry) => ({
    color: talentNameColor(entry.color) ?? undefined,
  });

  const heading = (
    <>
      <h2 id={headingId} className={SECTION_HEADING}>
        {labels.heading}
      </h2>
      {reserve && labels.zoneNote ? (
        // Only for a viewer with another clock (the head script's attribute before
        // hydration, the zone after): a viewer on Japan's clock, or without
        // JavaScript, sees the section as before #431 (#449 review).
        <p
          className={cn('mt-2 text-muted text-sm', zone ? 'block' : 'hidden viewer-other:block')}
          data-testid="celebration-zone-note"
        >
          {labels.zoneNote}{' '}
          <span
            // Room for two lines on a phone, kept once filled so nothing moves.
            className="block min-h-[2lh] text-accent md:inline md:min-h-0"
            data-testid="celebration-zone"
          >
            {zone ? zoneSentence(zone, labels, locale) : null}
          </span>
        </p>
      ) : null}
    </>
  );

  if (!today) {
    // The same height as a lead and a few rows, so the page doesn't jump when it fills in.
    return (
      <section aria-labelledby={headingId} className={className} aria-busy="true">
        {heading}
        <div className="min-h-[360px]" data-testid="celebration-calendar-loading" />
      </section>
    );
  }

  const plan = planCelebrationWeek(talents, today);
  // "starts Fri 10 AM your time": when that day in Japan starts on the viewer's clock.
  const rowLocal = (entry: CelebrationEntry) =>
    zone
      ? fillTemplate(labels.rowLocal, {
          start: localMoment(japanDayStart(entry.date), zone, locale, true),
        })
      : '';
  const rows = showLater ? [...plan.week, ...plan.later] : plan.week;

  return (
    <section aria-labelledby={headingId} className={className} data-testid="celebration-calendar">
      {heading}

      {plan.lead.length === 0 ? (
        <p className="mt-6 text-muted" data-testid="celebration-empty">
          {labels.empty}
        </p>
      ) : (
        <>
          <ul className="mt-6 flex flex-col gap-5 md:mt-7 md:gap-6">
            {plan.lead.map((entry) => (
              <li key={entry.talentId} data-testid={`celebration-lead-${entry.talentId}`}>
                <Link
                  href={talentPath(locale, entry.talentId)}
                  className={cn(LINK, 'flex items-center gap-4 md:gap-7')}
                >
                  <span
                    className="shrink-0 rounded-full"
                    style={{ boxShadow: `0 0 0 3px var(--hs-page), 0 0 0 5px ${entry.color}` }}
                  >
                    <TalentAvatar
                      picture={pictures[entry.talentId]}
                      color={entry.color}
                      size="lg"
                    />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-muted text-sm">
                      {leadDate(entry, labels, locale)}
                    </span>
                    <span className="block break-keep font-light text-[24px] leading-[1.3] tracking-[-0.02em] [overflow-wrap:anywhere] md:text-[40px]">
                      <span
                        className="decoration-1 underline-offset-4 group-hover:underline"
                        style={nameStyle(entry)}
                      >
                        {entry.name}
                      </span>{' '}
                      <span className="block md:inline">{whatLabel(entry, labels, locale)}</span>
                    </span>
                    {reserve ? (
                      <span
                        className={cn(
                          'text-accent text-sm',
                          zone
                            ? 'block min-h-[2lh] md:min-h-[1lh]'
                            : 'hidden viewer-other:block viewer-other:min-h-[2lh] md:viewer-other:min-h-[1lh]',
                        )}
                        data-testid={`celebration-lead-local-${entry.talentId}`}
                      >
                        {zone
                          ? fillNodes(labels.leadLocal, {
                              // Each moment stays on one line: "Thu 10:00 AM".
                              start: (
                                <span className="whitespace-nowrap">
                                  {localMoment(japanDayStart(entry.date), zone, locale)}
                                </span>
                              ),
                              end: (
                                <span className="whitespace-nowrap">
                                  {localMoment(japanDayEnd(entry.date), zone, locale)}
                                </span>
                              ),
                            })
                          : null}
                      </span>
                    ) : null}
                  </span>
                </Link>
              </li>
            ))}
          </ul>

          {rows.length > 0 ? (
            <ol className="mt-5 md:mt-7" aria-label={labels.listAria}>
              {rows.map((entry) => (
                <li
                  key={`${entry.talentId}-${entry.date}`}
                  className="border-line border-t"
                  data-testid={`celebration-row-${entry.talentId}`}
                >
                  <Link
                    href={talentPath(locale, entry.talentId)}
                    className={cn(
                      LINK,
                      'flex min-h-16 items-center gap-3.5 py-2 md:grid md:grid-cols-[150px_48px_minmax(0,1fr)] md:gap-4',
                    )}
                  >
                    <span className="hidden text-muted text-sm md:block">
                      {rowDate(entry, labels, locale)}
                    </span>
                    <TalentAvatar
                      picture={pictures[entry.talentId]}
                      color={entry.color}
                      size="md"
                    />
                    <span className="min-w-0">
                      <span className="break-keep [overflow-wrap:anywhere]">
                        <span
                          className="decoration-1 underline-offset-4 group-hover:underline"
                          style={nameStyle(entry)}
                        >
                          {entry.name}
                        </span>
                        <span className="ml-2 text-muted md:ml-3">
                          {whatLabel(entry, labels, locale)}
                        </span>
                      </span>
                      <span className="block text-muted text-xs md:hidden">
                        {rowDate(entry, labels, locale)}
                      </span>
                      {/* Phone: the viewer's time on its own line under the date, so the
                          room kept for it is one line at every width. */}
                      {reserve ? (
                        <span
                          className={cn(
                            'text-accent text-xs',
                            zone
                              ? 'block min-h-[1lh] md:hidden'
                              : 'hidden max-md:viewer-other:block max-md:viewer-other:min-h-[1lh]',
                          )}
                          data-testid={`celebration-row-local-phone-${entry.talentId}`}
                        >
                          {rowLocal(entry)}
                        </span>
                      ) : null}
                      {zone ? (
                        <span
                          className="hidden text-accent text-xs md:block"
                          data-testid={`celebration-row-local-${entry.talentId}`}
                        >
                          {rowLocal(entry)}
                        </span>
                      ) : null}
                    </span>
                  </Link>
                </li>
              ))}
            </ol>
          ) : null}

          {!showLater && plan.later.length > 0 ? (
            <button
              type="button"
              onClick={() => setShowLater(true)}
              className={cn(MORE_BUTTON, 'mt-3')}
              data-testid="celebration-show-later"
            >
              {fillTemplate(labels.showMore, { count: plan.later.length })}
            </button>
          ) : null}
        </>
      )}
    </section>
  );
}

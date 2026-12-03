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
import type { Locale } from '@/i18n/config';
import type { Dictionary } from '@/i18n/types';
import { cn } from '@/utils/cn';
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

/** 「12月5日・明日」, 「12月6日・土」. */
function rowDate(entry: CelebrationEntry, labels: CelebrationLabels, locale: Locale): string {
  return fillTemplate(labels.dateWithDay, {
    date: formatDate(entry.date, locale),
    day: entry.daysUntil === 1 ? labels.tomorrow : formatWeekday(entry.date, locale),
  });
}

/** 「今日・12月4日」, or 「次は・12月5日・明日」 when nobody is celebrated today. */
function leadDate(entry: CelebrationEntry, labels: CelebrationLabels, locale: Locale): string {
  const date = formatDate(entry.date, locale);
  if (entry.daysUntil === 0) return fillTemplate(labels.today, { date });
  const when =
    entry.daysUntil === 1
      ? labels.tomorrow
      : fillTemplate(labels.inDays, { days: entry.daysUntil });
  return fillTemplate(labels.next, { date, when });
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
  className,
}: CelebrationCalendarProps) {
  const headingId = useId();
  const [today, setToday] = useState<string | null>(referenceDate ?? null);
  const [showLater, setShowLater] = useState(false);

  useEffect(() => {
    setToday(referenceDate ?? japanToday(new Date()));
  }, [referenceDate]);

  const nameStyle = (entry: CelebrationEntry) => ({
    color: talentNameColor(entry.color) ?? undefined,
  });

  const heading = (
    <h2 id={headingId} className={SECTION_HEADING}>
      {labels.heading}
    </h2>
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

'use client';

import { useEffect, useMemo, useState } from 'react';

import { buildCelebrationCalendar } from '@/domain/calendar';
import type { Talent } from '@/domain/types';

export interface CelebrationCalendarProps {
  talents: Talent[];
  /**
   * "YYYY-MM-DD" anchor for "today". Pass it in tests/stories for determinism.
   * When omitted, the component resolves "today" on the client after mount, so
   * the route stays statically prerenderable under Cache Components (no server
   * clock read).
   */
  referenceDate?: string;
  horizonDays?: number;
  className?: string;
}

function ordinal(n: number): string {
  const suffixes = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return `${n}${suffixes[(v - 20) % 10] ?? suffixes[v] ?? suffixes[0]}`;
}

function whenLabel(daysUntil: number): string {
  if (daysUntil === 0) return 'Today';
  if (daysUntil === 1) return 'Tomorrow';
  return `in ${daysUntil} days`;
}

/**
 * Upcoming birthdays and debut anniversaries. The schedule is computed by the
 * pure, deterministic `buildCelebrationCalendar`; "today" is the only impurity
 * and is resolved client-side (or injected via `referenceDate`).
 */
export function CelebrationCalendar({
  talents,
  referenceDate,
  horizonDays = 30,
  className,
}: CelebrationCalendarProps) {
  const [today, setToday] = useState<string | null>(referenceDate ?? null);

  useEffect(() => {
    if (referenceDate) {
      setToday(referenceDate);
      return;
    }
    setToday(new Date().toISOString().slice(0, 10));
  }, [referenceDate]);

  const celebrations = useMemo(
    () => (today ? buildCelebrationCalendar(talents, { referenceDate: today, horizonDays }) : []),
    [talents, today, horizonDays],
  );

  if (!today) {
    return (
      <p className="py-8 text-center text-sm text-white/40" data-testid="calendar-loading">
        Loading celebrations…
      </p>
    );
  }

  return (
    <figure className={className} data-testid="celebration-calendar">
      {celebrations.length === 0 ? (
        <p className="py-8 text-center text-sm text-white/50" data-testid="calendar-empty">
          No celebrations in the next {horizonDays} days.
        </p>
      ) : (
        <ul
          className="flex flex-col gap-2"
          aria-label={`Upcoming celebrations in the next ${horizonDays} days`}
        >
          {celebrations.map((c) => (
            <li
              key={`${c.talentId}-${c.kind}`}
              className="flex items-center gap-3"
              data-testid={`celebration-${c.talentId}-${c.kind}`}
            >
              <span
                aria-hidden="true"
                className="h-2.5 w-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: c.color }}
              />
              <span className="flex-1 text-sm text-white/90">
                <span className="font-medium">{c.name}</span>{' '}
                <span className="text-white/50">
                  {c.kind === 'birthday'
                    ? 'birthday'
                    : `${ordinal(c.yearsSince ?? 0)} debut anniversary`}
                </span>
              </span>
              <span className="shrink-0 text-right text-xs tabular-nums text-white/50">
                {c.monthDay} · {whenLabel(c.daysUntil)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </figure>
  );
}

'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';

import { buildCelebrationCalendar, type Celebration } from '@/domain/calendar';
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

// SVG strip geometry. Rendered at intrinsic size, scaled responsively via the
// viewBox; the strip is decorative (the list below is the accessible source).
const STRIP_W = 720;
const STRIP_H = 58;
const PAD = 12;
const AXIS_Y = 36;
const INNER_W = STRIP_W - 2 * PAD;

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

const kindLabel = (c: Celebration): string =>
  c.kind === 'birthday' ? 'birthday' : `${ordinal(c.yearsSince ?? 0)} debut anniversary`;

const celebrationKey = (c: Celebration): string => `${c.talentId}-${c.kind}`;

/**
 * Upcoming birthdays and debut anniversaries. The schedule is computed by the
 * pure, deterministic `buildCelebrationCalendar`; "today" is the only impurity
 * and is resolved client-side (or injected via `referenceDate`).
 *
 * The view has two layers: a decorative countdown strip (an SVG timeline of pins
 * — ● birthday, ◆ anniversary — positioned by days-until) for at-a-glance
 * scanning, and a grouped, fully-labelled list beneath it that links each talent
 * to their analytics page. The strip is `aria-hidden`; the list is the
 * accessible source of truth.
 */
export function CelebrationCalendar({
  talents,
  referenceDate,
  horizonDays = 30,
  className,
}: CelebrationCalendarProps) {
  const [today, setToday] = useState<string | null>(referenceDate ?? null);
  const [hovered, setHovered] = useState<string | null>(null);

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

  // Group for the list: soonest first within each band; empty bands are dropped.
  const groups = useMemo(() => {
    const bands = [
      { key: 'today', label: 'Today', match: (d: number) => d === 0 },
      { key: 'week', label: 'Next 7 days', match: (d: number) => d >= 1 && d <= 7 },
      { key: 'later', label: 'Later', match: (d: number) => d > 7 },
    ];
    return bands
      .map((band) => ({
        ...band,
        items: celebrations.filter((c) => band.match(c.daysUntil)),
      }))
      .filter((band) => band.items.length > 0);
  }, [celebrations]);

  // Axis ticks: ~weekly for a month horizon, ~monthly for a long (year) horizon.
  const ticks = useMemo(() => {
    const monthly = horizonDays > 100;
    const step = monthly ? 30 : 7;
    const out: { d: number; label: string }[] = [];
    for (let d = step; d < horizonDays; d += step) {
      out.push({ d, label: monthly ? `+${Math.round(d / 30)}mo` : `+${d}d` });
    }
    return out;
  }, [horizonDays]);

  const xAt = (days: number): number =>
    PAD + (horizonDays === 0 ? 0 : Math.min(1, days / horizonDays)) * INNER_W;

  if (!today) {
    return (
      <p className="py-8 text-center text-sm text-white/40" data-testid="calendar-loading">
        Loading celebrations…
      </p>
    );
  }

  if (celebrations.length === 0) {
    return (
      <figure className={className} data-testid="celebration-calendar">
        <p className="py-8 text-center text-sm text-white/50" data-testid="calendar-empty">
          No celebrations in the next {horizonDays} days.
        </p>
      </figure>
    );
  }

  return (
    <figure className={className} data-testid="celebration-calendar">
      {/* Decorative countdown strip. Pointer-only; the list below is accessible. */}
      <div className="mb-5 overflow-x-auto" aria-hidden="true">
        <svg
          aria-hidden="true"
          viewBox={`0 0 ${STRIP_W} ${STRIP_H}`}
          className="w-full"
          style={{ minWidth: 320 }}
          data-testid="celebration-strip"
        >
          {/* axis */}
          <line
            x1={PAD}
            y1={AXIS_Y}
            x2={STRIP_W - PAD}
            y2={AXIS_Y}
            stroke="rgba(255,255,255,0.15)"
            strokeWidth={1}
          />
          {/* today marker */}
          <line
            x1={xAt(0)}
            y1={AXIS_Y - 10}
            x2={xAt(0)}
            y2={AXIS_Y + 6}
            stroke="rgba(255,255,255,0.6)"
            strokeWidth={1.5}
          />
          <text
            x={xAt(0)}
            y={AXIS_Y + 18}
            textAnchor="start"
            fontSize={9}
            fill="rgba(255,255,255,0.55)"
          >
            Today
          </text>
          {ticks.map((tick) => (
            <g key={tick.d}>
              <line
                x1={xAt(tick.d)}
                y1={AXIS_Y - 4}
                x2={xAt(tick.d)}
                y2={AXIS_Y + 4}
                stroke="rgba(255,255,255,0.15)"
                strokeWidth={1}
              />
              <text
                x={xAt(tick.d)}
                y={AXIS_Y + 18}
                textAnchor="middle"
                fontSize={9}
                fill="rgba(255,255,255,0.35)"
              >
                {tick.label}
              </text>
            </g>
          ))}
          {/* celebration pins, alternating above/below the axis to reduce overlap */}
          {celebrations.map((c, i) => {
            const key = celebrationKey(c);
            const cx = xAt(c.daysUntil);
            const cy = AXIS_Y + (i % 2 === 0 ? -10 : 10);
            const isHovered = hovered === key;
            const r = isHovered ? 6 : 4;
            const labelX = Math.max(40, Math.min(STRIP_W - 40, cx));
            return (
              // biome-ignore lint/a11y/noStaticElementInteractions: pointer-only highlight on a decorative pin; the same data is in the labelled list below.
              <g
                key={key}
                onMouseEnter={() => setHovered(key)}
                onMouseLeave={() => setHovered(null)}
              >
                <line
                  x1={cx}
                  y1={AXIS_Y}
                  x2={cx}
                  y2={cy}
                  stroke={c.color}
                  strokeOpacity={0.5}
                  strokeWidth={1}
                />
                {c.kind === 'birthday' ? (
                  <circle cx={cx} cy={cy} r={r} fill={c.color} stroke="#0b0b14" strokeWidth={1} />
                ) : (
                  <rect
                    x={cx - r}
                    y={cy - r}
                    width={r * 2}
                    height={r * 2}
                    rx={1}
                    fill={c.color}
                    stroke="#0b0b14"
                    strokeWidth={1}
                    transform={`rotate(45 ${cx} ${cy})`}
                  />
                )}
                {isHovered && (
                  <text
                    x={labelX}
                    y={cy < AXIS_Y ? cy - 9 : cy + 14}
                    textAnchor="middle"
                    fontSize={10}
                    fill="#ffffff"
                  >
                    {c.name}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>

      {/* legend */}
      <div className="mb-3 flex items-center gap-4 text-xs text-white/50" aria-hidden="true">
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rounded-full bg-white/60" /> Birthday
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rotate-45 rounded-[1px] bg-white/60" /> Debut
          anniversary
        </span>
      </div>

      <div className="flex flex-col gap-4">
        {groups.map((group) => (
          <div key={group.key}>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-white/40">
              {group.label}
            </h3>
            <ul className="flex flex-col gap-2" aria-label={`Celebrations ${group.label}`}>
              {group.items.map((c) => (
                <li
                  key={celebrationKey(c)}
                  className="flex items-center gap-3"
                  data-testid={`celebration-${c.talentId}-${c.kind}`}
                  onMouseEnter={() => setHovered(celebrationKey(c))}
                  onMouseLeave={() => setHovered(null)}
                >
                  <span
                    aria-hidden="true"
                    className={`h-2.5 w-2.5 shrink-0 ${c.kind === 'birthday' ? 'rounded-full' : 'rotate-45 rounded-[1px]'}`}
                    style={{ backgroundColor: c.color }}
                  />
                  <span className="flex-1 text-sm text-white/90">
                    <Link
                      href={`/analytics/${c.talentId}`}
                      className="rounded font-medium transition hover:text-white hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-fuchsia-400"
                    >
                      {c.name}
                    </Link>{' '}
                    <span className="text-white/50">{kindLabel(c)}</span>
                  </span>
                  <span className="shrink-0 text-right text-xs tabular-nums text-white/50">
                    {c.monthDay} · {whenLabel(c.daysUntil)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </figure>
  );
}

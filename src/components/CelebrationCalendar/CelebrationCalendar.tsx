'use client';

import Link from 'next/link';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';

import { buildCelebrationCalendar, type Celebration } from '@/domain/calendar';
import type { Talent } from '@/domain/types';
import type { Locale } from '@/i18n/config';
import type { Dictionary } from '@/i18n/types';

/**
 * Every user-facing string the component renders. Sourced from `en.json` so the
 * dictionary remains the single source of truth (`ja.json` is checked against
 * it). The analytics pages pass the locale-resolved bundle; the English defaults
 * below keep the component self-contained for tests and Storybook.
 */
export type CelebrationLabels = Dictionary['celebrationCalendar'];

const DEFAULT_LABELS: CelebrationLabels = {
  loading: 'Loading celebrations…',
  empty: 'No celebrations in the next {days} days.',
  today: 'Today',
  tomorrow: 'Tomorrow',
  inDays: 'in {days} days',
  birthday: 'birthday',
  anniversary: '{n} debut anniversary',
  legendBirthday: 'Birthday',
  legendAnniversary: 'Debut anniversary',
  bandToday: 'Today',
  bandWeek: 'Next 7 days',
  bandLater: 'Later',
  axisToday: 'Today',
  tickDays: '+{n}d',
  tickMonths: '+{n}mo',
  viewDetails: 'View details',
  modalTitle: 'Upcoming celebrations',
  modalSub: 'Birthdays and debut anniversaries, soonest first.',
  close: 'Close',
  timelineAria: 'Timeline of upcoming celebrations',
  listAria: 'Celebrations — {band}',
  countOne: '{count} celebration',
  countOther: '{count} celebrations',
};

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
  /** Locale-resolved strings. Defaults to English so the component stands alone. */
  labels?: CelebrationLabels;
  /** Active locale — drives `Intl` date/ordinal formatting and link prefixes. */
  locale?: Locale;
}

// ---------------------------------------------------------------------------
// Small pure helpers
// ---------------------------------------------------------------------------

/** Replace `{token}` placeholders in a dictionary string. */
function fill(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, key) => String(vars[key] ?? ''));
}

/** English ordinal ("1st", "2nd", "3rd", "11th"…). */
function ordinalEn(n: number): string {
  const suffixes = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return `${n}${suffixes[(v - 20) % 10] ?? suffixes[v] ?? suffixes[0]}`;
}

const celebrationKey = (c: Celebration): string => `${c.talentId}-${c.kind}`;

/** First grapheme of a name, used as the marker/avatar glyph. */
function initialOf(name: string): string {
  return [...name][0]?.toUpperCase() ?? '?';
}

/**
 * Pick black or white text for a marker so the initial stays legible on the
 * talent's brand colour. Simple perceived-luminance threshold (sRGB).
 */
function readableTextColor(hex: string): string {
  const match = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!match) return '#ffffff';
  const int = Number.parseInt(match[1], 16);
  const r = (int >> 16) & 255;
  const g = (int >> 8) & 255;
  const b = int & 255;
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.6 ? '#0b0b14' : '#ffffff';
}

/** "Jun 12" / "6月12日" — year-agnostic, since VTuber birthdays carry no year. */
function formatMonthDay(locale: Locale, monthDay: string): string {
  const [m, d] = monthDay.split('-').map(Number);
  if (!Number.isInteger(m) || !Number.isInteger(d)) return monthDay;
  // 2024 is a leap year so 02-29 is valid; the year never reaches the output.
  const date = new Date(Date.UTC(2024, m - 1, d));
  return new Intl.DateTimeFormat(locale, {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

function whenLabel(labels: CelebrationLabels, daysUntil: number): string {
  if (daysUntil === 0) return labels.today;
  if (daysUntil === 1) return labels.tomorrow;
  return fill(labels.inDays, { days: daysUntil });
}

function kindLabel(labels: CelebrationLabels, locale: Locale, c: Celebration): string {
  if (c.kind === 'birthday') return labels.birthday;
  const years = c.yearsSince ?? 0;
  // English wants an ordinal ("3rd debut anniversary"); Japanese et al. read the
  // plain number ("デビュー3周年"). The word order lives in the template.
  const n = locale === 'en' ? ordinalEn(years) : String(years);
  return fill(labels.anniversary, { n });
}

/** Full marker/screen-reader description for one celebration. */
function describe(labels: CelebrationLabels, locale: Locale, c: Celebration): string {
  return `${c.name} — ${kindLabel(labels, locale, c)} · ${formatMonthDay(locale, c.monthDay)} · ${whenLabel(labels, c.daysUntil)}`;
}

// ---------------------------------------------------------------------------
// Timeline geometry
//
// The strip is one responsive SVG (axis + ticks + connector lines, drawn with
// `preserveAspectRatio="none"` so a normalized 1000×100 viewBox stretches to the
// container box) with an HTML layer of marker buttons positioned by the same
// percentages on top. Lines use `vector-effect="non-scaling-stroke"` so they
// stay crisp despite the non-uniform scale; the round/diamond markers and their
// tooltips are HTML, so they never distort and the tooltips can be pure Tailwind.
// ---------------------------------------------------------------------------

const VB_W = 1000;
const PAD_X = 28;
const INNER_X = VB_W - 2 * PAD_X;
const AXIS_VY = 50;
// Lanes alternate above/below the axis; the greedy assignment fills the first
// lane with room, so close-together marks fan out instead of colliding.
const LANES = [30, 70, 16, 84] as const;
const LANE_MIN_GAP = 46; // viewBox-x units (~28px marker at a ~600px-wide card)

type Placement = 'above' | 'below';
type Align = 'start' | 'center' | 'end';

interface PlacedMark {
  c: Celebration;
  vx: number;
  vy: number;
  placement: Placement;
  align: Align;
}

function placeMarks(celebrations: Celebration[], vx: (days: number) => number): PlacedMark[] {
  const lastVx = LANES.map(() => Number.NEGATIVE_INFINITY);
  return celebrations.map((c) => {
    const x = vx(c.daysUntil);
    let lane = LANES.findIndex((_, i) => x - lastVx[i] >= LANE_MIN_GAP);
    if (lane === -1) lane = lastVx.indexOf(Math.min(...lastVx)); // least-crowded
    lastVx[lane] = x;
    const vy = LANES[lane];
    return {
      c,
      vx: x,
      vy,
      // Point the tooltip toward the vertical centre (above-axis marks open
      // downward, below-axis marks open upward) so it never clips the top/bottom
      // edge or the card heading that sits above the strip.
      placement: vy < AXIS_VY ? 'below' : 'above',
      align: x < 130 ? 'start' : x > VB_W - 130 ? 'end' : 'center',
    };
  });
}

// ---------------------------------------------------------------------------
// Shared presentational pieces
// ---------------------------------------------------------------------------

/** Round (birthday) or diamond (anniversary) chip bearing the talent's initial. */
function Avatar({ c, size }: { c: Celebration; size: string }) {
  return (
    <span aria-hidden="true" className={`relative grid shrink-0 place-items-center ${size}`}>
      <span
        className={`absolute inset-0 ${c.kind === 'birthday' ? 'rounded-full' : 'rotate-45 rounded-[3px]'}`}
        style={{ backgroundColor: c.color }}
      />
      <span
        className="relative text-[10px] font-bold leading-none"
        style={{ color: readableTextColor(c.color) }}
      >
        {initialOf(c.name)}
      </span>
    </span>
  );
}

interface BandGroup {
  key: string;
  label: string;
  items: Celebration[];
}

function CelebrationRow({
  c,
  labels,
  locale,
  testId,
}: {
  c: Celebration;
  labels: CelebrationLabels;
  locale: Locale;
  testId?: string;
}) {
  return (
    <li className="flex items-center gap-3" data-testid={testId}>
      <Avatar c={c} size="h-6 w-6" />
      <span className="flex-1 text-sm text-white/90">
        <Link
          href={`/${locale}/analytics/${c.talentId}`}
          className="rounded font-medium transition hover:text-white hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-fuchsia-400"
        >
          {c.name}
        </Link>{' '}
        <span className="text-white/50">{kindLabel(labels, locale, c)}</span>
      </span>
      <span className="shrink-0 text-right text-xs tabular-nums text-white/50">
        {formatMonthDay(locale, c.monthDay)} · {whenLabel(labels, c.daysUntil)}
      </span>
    </li>
  );
}

function BandList({
  groups,
  labels,
  locale,
  testIdPrefix,
}: {
  groups: BandGroup[];
  labels: CelebrationLabels;
  locale: Locale;
  /** When set, each row gets `${prefix}-${talentId}-${kind}` for tests. */
  testIdPrefix?: string;
}) {
  return (
    <div className="flex flex-col gap-4">
      {groups.map((group) => (
        <div key={group.key}>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-white/40">
            {group.label}
          </h3>
          <ul
            className="flex flex-col gap-2"
            aria-label={fill(labels.listAria, { band: group.label })}
          >
            {group.items.map((c) => (
              <CelebrationRow
                key={celebrationKey(c)}
                c={c}
                labels={labels}
                locale={locale}
                testId={testIdPrefix ? `${testIdPrefix}-${celebrationKey(c)}` : undefined}
              />
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

function Legend({ labels }: { labels: CelebrationLabels }) {
  return (
    <div className="flex items-center gap-4 text-xs text-white/50" aria-hidden="true">
      <span className="flex items-center gap-1.5">
        <span className="inline-block h-2.5 w-2.5 rounded-full bg-white/60" />{' '}
        {labels.legendBirthday}
      </span>
      <span className="flex items-center gap-1.5">
        <span className="inline-block h-2.5 w-2.5 rotate-45 rounded-[1px] bg-white/60" />{' '}
        {labels.legendAnniversary}
      </span>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Timeline (decorative + mouse-interactive). The accessible source of truth is
// the list below it and the modal, so the strip is `aria-hidden` and its marker
// buttons are out of the tab order; keyboard users reach everything via the
// list and the "View details" button.
// ---------------------------------------------------------------------------

function Timeline({
  marks,
  ticks,
  todayVx,
  labels,
  locale,
  onSelect,
}: {
  marks: PlacedMark[];
  ticks: { vx: number; label: string }[];
  todayVx: number;
  labels: CelebrationLabels;
  locale: Locale;
  onSelect: () => void;
}) {
  const alignClass: Record<Align, string> = {
    start: 'left-0',
    center: 'left-1/2 -translate-x-1/2',
    end: 'right-0',
  };

  return (
    <div className="relative h-40 w-full sm:h-48" aria-hidden="true">
      <svg
        className="absolute inset-0 h-full w-full"
        viewBox={`0 0 ${VB_W} 100`}
        preserveAspectRatio="none"
        data-testid="celebration-strip"
      >
        <title>{labels.timelineAria}</title>
        <defs>
          <linearGradient id="celebration-axis" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#e879f9" stopOpacity="0.5" />
            <stop offset="1" stopColor="#ffffff" stopOpacity="0.08" />
          </linearGradient>
        </defs>

        <line
          x1={PAD_X}
          y1={AXIS_VY}
          x2={VB_W - PAD_X}
          y2={AXIS_VY}
          stroke="url(#celebration-axis)"
          strokeWidth={1.5}
          vectorEffect="non-scaling-stroke"
        />

        {ticks.map((tick) => (
          <line
            key={tick.vx}
            x1={tick.vx}
            y1={AXIS_VY - 4}
            x2={tick.vx}
            y2={AXIS_VY + 4}
            stroke="rgba(255,255,255,0.18)"
            strokeWidth={1}
            vectorEffect="non-scaling-stroke"
          />
        ))}

        <line
          x1={todayVx}
          y1={AXIS_VY - 9}
          x2={todayVx}
          y2={AXIS_VY + 9}
          stroke="rgba(255,255,255,0.7)"
          strokeWidth={1.5}
          vectorEffect="non-scaling-stroke"
        />

        {marks.map(({ c, vx, vy }) => (
          <line
            key={celebrationKey(c)}
            x1={vx}
            y1={AXIS_VY}
            x2={vx}
            y2={vy}
            stroke={c.color}
            strokeOpacity={0.5}
            strokeWidth={1}
            vectorEffect="non-scaling-stroke"
          />
        ))}
      </svg>

      {/* Axis labels (HTML so the non-uniform SVG scale never distorts text). */}
      <span className="absolute left-1 top-[51%] text-[10px] font-medium text-white/55">
        {labels.axisToday}
      </span>
      {ticks.map((tick) => (
        <span
          key={tick.vx}
          className="absolute top-[51%] -translate-x-1/2 whitespace-nowrap text-[10px] text-white/35"
          style={{ left: `${tick.vx / 10}%` }}
        >
          {tick.label}
        </span>
      ))}

      {/* Marker buttons + pure-Tailwind hover tooltips. */}
      {marks.map(({ c, vx, vy, placement, align }) => (
        <div
          key={celebrationKey(c)}
          className="group absolute z-10 -translate-x-1/2 -translate-y-1/2 hover:z-20"
          style={{ left: `${vx / 10}%`, top: `${vy}%` }}
        >
          <button
            type="button"
            tabIndex={-1}
            onClick={onSelect}
            aria-label={describe(labels, locale, c)}
            className="relative grid h-7 w-7 cursor-pointer place-items-center rounded-full outline-none transition duration-150 hover:scale-110"
          >
            <span
              className={`absolute inset-0 shadow-[0_0_0_2px_#0b0b14] ${c.kind === 'birthday' ? 'rounded-full' : 'rotate-45 rounded-[3px]'}`}
              style={{ backgroundColor: c.color }}
            />
            <span
              className="relative text-[11px] font-bold leading-none"
              style={{ color: readableTextColor(c.color) }}
            >
              {initialOf(c.name)}
            </span>
          </button>

          {/* The padding (pb-2/pt-2) is a transparent bridge inside the hover
              target, so the pointer can travel onto the card without crossing a
              gap that would dismiss it (WCAG 1.4.13 hoverable). */}
          <span
            className={`pointer-events-none absolute z-30 opacity-0 transition-opacity duration-150 group-hover:pointer-events-auto group-hover:opacity-100 ${
              placement === 'above' ? 'bottom-full pb-2' : 'top-full pt-2'
            } ${alignClass[align]}`}
          >
            <span className="flex w-max max-w-[200px] items-center gap-2 rounded-lg border border-white/10 bg-[#15151f] px-3 py-2 shadow-xl">
              <Avatar c={c} size="h-6 w-6" />
              <span className="min-w-0">
                <span className="block truncate text-xs font-semibold text-white">{c.name}</span>
                <span className="block text-[11px] text-white/55">
                  {kindLabel(labels, locale, c)}
                </span>
                <span className="block text-[11px] tabular-nums text-white/45">
                  {formatMonthDay(locale, c.monthDay)} · {whenLabel(labels, c.daysUntil)}
                </span>
              </span>
            </span>
          </span>
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Detail modal — native <dialog> (top layer, focus trap, Esc for free; no
// library). `closedby="any"` adds backdrop light-dismiss where supported; the
// ✕ button and Esc cover every browser.
// ---------------------------------------------------------------------------

function DetailModal({
  open,
  onClose,
  groups,
  count,
  labels,
  locale,
}: {
  open: boolean;
  onClose: () => void;
  groups: BandGroup[];
  count: number;
  labels: CelebrationLabels;
  locale: Locale;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    else if (!open && dialog.open) dialog.close();
  }, [open]);

  const countLabel = fill(count === 1 ? labels.countOne : labels.countOther, { count });

  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: backdrop dismiss is supplementary; native Esc (onClose) and the ✕ button are the keyboard paths.
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={(event) => {
        // Backdrop click (target is the dialog itself) dismisses; clicks on the
        // inner content keep target !== currentTarget, so they don't close it.
        if (event.target === event.currentTarget) onClose();
      }}
      className="fixed inset-0 m-auto h-fit max-h-[85vh] w-[min(100%-1.5rem,42rem)] rounded-2xl border border-white/10 bg-[#15151f] p-0 text-white opacity-100 shadow-2xl transition-opacity duration-200 backdrop:bg-black/60 backdrop:backdrop-blur-sm starting:open:opacity-0"
    >
      {open && (
        <div className="flex max-h-[85vh] flex-col">
          <header className="flex items-start justify-between gap-4 border-b border-white/10 px-5 py-4">
            <div className="min-w-0">
              <h2 id={titleId} className="text-lg font-semibold">
                {labels.modalTitle}
              </h2>
              <p className="mt-0.5 text-sm text-white/50">
                {labels.modalSub} · {countLabel}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={labels.close}
              className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-white/60 transition hover:bg-white/10 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-fuchsia-400"
            >
              <span aria-hidden="true" className="text-lg leading-none">
                ✕
              </span>
            </button>
          </header>
          <div className="overflow-y-auto px-5 py-4">
            <div className="mb-4">
              <Legend labels={labels} />
            </div>
            <BandList groups={groups} labels={labels} locale={locale} />
          </div>
        </div>
      )}
    </dialog>
  );
}

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------

/**
 * Upcoming birthdays and debut anniversaries. The schedule comes from the pure,
 * deterministic `buildCelebrationCalendar`; "today" is the only impurity and is
 * resolved client-side (or injected via `referenceDate`).
 *
 * Three layers: an enlarged, interactive SVG timeline of marker chips (●
 * birthday, ◆ anniversary) with pure-Tailwind hover tooltips; a grouped,
 * fully-labelled list (the accessible source of truth); and a "View details"
 * modal with the same list at reading size. All text is translatable via
 * `labels`/`locale`.
 */
export function CelebrationCalendar({
  talents,
  referenceDate,
  horizonDays = 30,
  className,
  labels = DEFAULT_LABELS,
  locale = 'en',
}: CelebrationCalendarProps) {
  const [today, setToday] = useState<string | null>(referenceDate ?? null);
  const [modalOpen, setModalOpen] = useState(false);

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

  // Group for the lists: soonest first within each band; empty bands are dropped.
  const groups = useMemo<BandGroup[]>(() => {
    const bands = [
      { key: 'today', label: labels.bandToday, match: (d: number) => d === 0 },
      { key: 'week', label: labels.bandWeek, match: (d: number) => d >= 1 && d <= 7 },
      { key: 'later', label: labels.bandLater, match: (d: number) => d > 7 },
    ];
    return bands
      .map((band) => ({ ...band, items: celebrations.filter((c) => band.match(c.daysUntil)) }))
      .filter((band) => band.items.length > 0);
  }, [celebrations, labels.bandToday, labels.bandWeek, labels.bandLater]);

  // Map a day-offset onto the normalized viewBox x-axis.
  const vx = useCallback(
    (days: number): number =>
      PAD_X + (horizonDays === 0 ? 0 : Math.min(1, days / horizonDays)) * INNER_X,
    [horizonDays],
  );

  // Axis ticks: ~weekly for a month horizon, ~monthly for a long (year) horizon.
  const ticks = useMemo(() => {
    const monthly = horizonDays > 100;
    const step = monthly ? 30 : 7;
    const out: { vx: number; label: string }[] = [];
    for (let d = step; d < horizonDays; d += step) {
      const n = monthly ? Math.round(d / 30) : d;
      out.push({ vx: vx(d), label: fill(monthly ? labels.tickMonths : labels.tickDays, { n }) });
    }
    return out;
  }, [horizonDays, vx, labels.tickDays, labels.tickMonths]);

  const marks = useMemo(() => placeMarks(celebrations, vx), [celebrations, vx]);

  if (!today) {
    return (
      <p className="py-8 text-center text-sm text-white/40" data-testid="calendar-loading">
        {labels.loading}
      </p>
    );
  }

  if (celebrations.length === 0) {
    return (
      <figure className={className} data-testid="celebration-calendar">
        <p className="py-8 text-center text-sm text-white/50" data-testid="calendar-empty">
          {fill(labels.empty, { days: horizonDays })}
        </p>
      </figure>
    );
  }

  return (
    <figure className={className} data-testid="celebration-calendar">
      <Timeline
        marks={marks}
        ticks={ticks}
        todayVx={vx(0)}
        labels={labels}
        locale={locale}
        onSelect={() => setModalOpen(true)}
      />

      <div className="mb-4 mt-5 flex items-center justify-between gap-3">
        <Legend labels={labels} />
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="shrink-0 rounded-full bg-white/10 px-3 py-1 text-sm text-white/70 transition hover:bg-white/20 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-fuchsia-400"
        >
          {labels.viewDetails}
        </button>
      </div>

      <BandList groups={groups} labels={labels} locale={locale} testIdPrefix="celebration" />

      <DetailModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        groups={groups}
        count={celebrations.length}
        labels={labels}
        locale={locale}
      />
    </figure>
  );
}

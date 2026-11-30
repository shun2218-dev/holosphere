'use client';

import {
  type PointerEvent,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import { Icon } from '@/components/ui/Icon';
import { VisuallyHidden } from '@/components/ui/VisuallyHidden';
import {
  bucketCategoryValue,
  bucketTotal,
  CATEGORY_COLORS,
  CATEGORY_GROUP_COLORS,
  type CategoryMetric,
  type ChartTrends,
  GROUP_OUTLINE,
  GROUP_SEPARATOR,
  isUnknownTime,
  REST_CATEGORIES,
  type TrendBucket,
  type TrendCategory,
} from '@/domain/tag/category-trends';
import {
  buildTrendAxis,
  buildTrendBands,
  buildYearTicks,
  CHART_SIZE,
} from '@/domain/tag/trend-chart';
import type { Locale } from '@/i18n/config';
import type { Dictionary } from '@/i18n/types';
import { cn } from '@/utils/cn';
import { formatDuration, formatPeriod } from '@/utils/format';
import { fillTemplate } from '@/utils/template';

/** The granularities the toggle offers — one prebuilt trend set per entry. */
export type TrendsGranularity = 'week' | 'month' | 'year';

export type GameCategoryTrendsLabels = Dictionary['categoryTrends']['chart'];

export interface GameCategoryTrendsProps {
  /**
   * Prebuilt trends per offered granularity (`buildCategoryTrends`), computed on
   * the server — the raw stream rows must never cross into the client payload
   * (at ~70k streams they once bloated the page by tens of MB). Each series is
   * a few hundred buckets at most.
   */
  trendsByGranularity: Record<TrendsGranularity, ChartTrends>;
  /**
   * The trends are in the five groups of `/tags` (`groupCategoryTrends`), which have
   * their own colours, outline and separators. Otherwise they are in all ten
   * categories.
   */
  grouped?: boolean;
  initialGranularity?: TrendsGranularity;
  locale: Locale;
  labels: GameCategoryTrendsLabels;
  className?: string;
}

const GRANULARITIES: TrendsGranularity[] = ['week', 'month', 'year'];
const METRICS: CategoryMetric[] = ['streams', 'minutes'];
/**
 * With more points than this, they are under 3px apart on a phone or tablet, and
 * lines as wide as elsewhere would hide the thin bands. Nine years of weeks are
 * about 480 points.
 */
const DENSE = 200;

/** The plot's left margin, which holds the numbers. */
const AXIS = 'ml-12';

const colorOf = (category: TrendCategory, grouped: boolean): string =>
  category === 'rest' || (grouped && category in CATEGORY_GROUP_COLORS)
    ? CATEGORY_GROUP_COLORS[category as keyof typeof CATEGORY_GROUP_COLORS]
    : CATEGORY_COLORS[category];

/** A press that started on the chart. It's kept after its release, for its click. */
interface Press {
  id: number;
  /**
   * While it's held: what to go back to if it turns into scrolling or zooming the page.
   * Only details with focus are opened again, because nothing else would close them.
   */
  before: { point: number | null; open: boolean } | null;
}

const percent = (share: number) => `${(100 * share).toFixed(2)}%`;

/**
 * A press that a screen reader makes, which is always in the middle of the chart. It
 * has no size, or on Android it's a 1px mouse with no pressure. This follows React
 * Aria's `isVirtualPointerEvent`, and no devices were tested. Some real touches on
 * Android have no size either.
 */
const isScreenReaderPress = ({ nativeEvent: press }: PointerEvent) =>
  (press.width === 0 && press.height === 0 && !/Android/i.test(navigator.userAgent)) ||
  (press.pointerType === 'mouse' &&
    press.width === 1 &&
    press.height === 1 &&
    press.pressure === 0 &&
    press.detail === 0);

/**
 * Game & Category Trends — a pure-SVG stacked area chart of hololive's stream
 * mix over time. The pure domain layer aggregates the streams and works out the
 * shapes. This component owns the toggles and the chosen point.
 *
 * Each stream is attributed to a single primary category, so the stacked height
 * of a bucket equals its stream count (or airtime). One `<path>` per category
 * keeps the DOM small regardless of how many buckets are shown. The shapes stretch
 * to fit the box, but the text is HTML, so it stays the same size on phones.
 *
 * Colour is never the only sign: the legend and the details run in the same order
 * as the bands. Everyone can get each point's numbers: point at or tap the chart,
 * or use the slider over it. Screen readers get its value in words, as well as a
 * summary and a table of totals.
 */
export function GameCategoryTrends({
  trendsByGranularity,
  grouped = false,
  initialGranularity = 'month',
  locale,
  labels,
  className,
}: GameCategoryTrendsProps) {
  const [granularity, setGranularity] = useState<TrendsGranularity>(initialGranularity);
  const [metric, setMetric] = useState<CategoryMetric>('streams');
  /** The slider's value. Null until a point is chosen, which means the newest. */
  const [point, setPoint] = useState<number | null>(null);
  const [open, setOpen] = useState(false);
  const slider = useRef<HTMLInputElement>(null);
  const overlay = useRef<HTMLDivElement>(null);
  const press = useRef<Press | null>(null);
  const noteId = useId();

  /** With focus, the arrow keys go on from here, and moving on hides the details. */
  const focusSlider = useCallback(() => slider.current?.focus({ preventScroll: true }), []);

  /** In a window without focus, the slider can still be the active element. */
  const hasFocus = useCallback(
    () => document.hasFocus() && document.activeElement === slider.current,
    [],
  );

  /** Ends the press, so the rest of it does nothing, and closes the details. */
  const close = useCallback(() => {
    press.current = null;
    setOpen(false);
  }, []);

  /** Ends the press for any other action. Details with focus stay open. */
  const interruptPress = useCallback(() => {
    const held = press.current?.before;
    press.current = null;
    // The release would have moved focus here. Without it, nothing would close them.
    if (held && !hasFocus()) setOpen(false);
  }, [hasFocus]);

  const undoPress = useCallback(() => {
    const before = press.current?.before;
    press.current = null;
    if (!before) return;
    setPoint(before.point);
    if (before.open) focusSlider();
    setOpen(before.open);
  }, [focusSlider]);

  // Everything outside the chart that ends a press, or closes details opened by
  // hovering. Always on the window, before anything else can stop these events, because
  // a press can be held while the details are closed. None of them are stopped here.
  useEffect(() => {
    const isHeld = (event: globalThis.PointerEvent) =>
      press.current?.before && press.current.id === event.pointerId;
    const onDown = (event: globalThis.PointerEvent) => {
      // A new gesture, so the last one is over.
      if (event.isPrimary) interruptPress();
    };
    const onMove = (event: globalThis.PointerEvent) => {
      // Only a mouse or a pen can move without a press, so its release was lost.
      if (isHeld(event) && event.pointerType !== 'touch' && event.buttons === 0) interruptPress();
    };
    const onUp = (event: globalThis.PointerEvent) => {
      // A finger's release is always sent to the chart, wherever it is.
      if (isHeld(event) && event.target !== overlay.current) interruptPress();
    };
    const onCancel = (event: globalThis.PointerEvent) => {
      if (isHeld(event)) undoPress();
    };
    const onFocusIn = (event: FocusEvent) => {
      // A press only takes focus away. Its release and its click give it to the slider.
      if (press.current?.before || event.target !== slider.current) interruptPress();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('pointermove', onMove, true);
    window.addEventListener('pointerup', onUp, true);
    window.addEventListener('pointercancel', onCancel, true);
    window.addEventListener('focusin', onFocusIn, true);
    // An element's blur doesn't bubble, so without capturing, this is only the window's.
    window.addEventListener('blur', close);
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('pointermove', onMove, true);
      window.removeEventListener('pointerup', onUp, true);
      window.removeEventListener('pointercancel', onCancel, true);
      window.removeEventListener('focusin', onFocusIn, true);
      window.removeEventListener('blur', close);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [close, interruptPress, undoPress]);

  // With new data, the same place can be another date.
  // biome-ignore lint/correctness/useExhaustiveDependencies: new data is what this runs for.
  useLayoutEffect(interruptPress, [trendsByGranularity, interruptPress]);

  const trends = trendsByGranularity[granularity];
  const { buckets } = trends;
  const last = buckets.length - 1;

  const axis = buildTrendAxis(trends, metric);
  const bands = useMemo(() => buildTrendBands(trends, metric), [trends, metric]);
  const hasChart = bands.length > 0;
  // When there's nothing to draw, or Next.js hides the page and keeps its state, the
  // chart can go without a leave or a blur.
  useLayoutEffect(() => (hasChart ? close : undefined), [hasChart, close]);
  const fromTop = useMemo(() => bands.toReversed(), [bands]);
  const yearTicks = useMemo(() => buildYearTicks(buckets), [buckets]);
  const totals = useMemo(
    () =>
      trends.categories.toReversed().map((category) => ({
        category,
        streams: buckets.reduce((sum, b) => sum + bucketCategoryValue(b, category, 'streams'), 0),
        minutes: buckets.reduce((sum, b) => sum + bucketCategoryValue(b, category, 'minutes'), 0),
      })),
    [trends.categories, buckets],
  );
  const peak = useMemo(
    () =>
      buckets.reduce<TrendBucket | undefined>(
        (best, b) => (best && bucketTotal(best, metric) >= bucketTotal(b, metric) ? best : b),
        undefined,
      ),
    [buckets, metric],
  );

  const number = new Intl.NumberFormat(locale);
  const formatValue = (value: number, unit: CategoryMetric = metric): string => {
    if (unit === 'minutes') return formatDuration(value, locale);
    return value === 1
      ? labels.streamOne
      : fillTemplate(labels.streamOther, { count: number.format(value) });
  };
  // Every step is exact in two digits. From 100,000, it's shortened to fit the margin.
  const axisNumber = new Intl.NumberFormat(locale, {
    notation: axis.max >= 100_000 ? 'compact' : 'standard',
    maximumSignificantDigits: 2,
  });
  const periodOf = (bucket: TrendBucket): string => {
    const date = formatPeriod(bucket.start, granularity, locale);
    return granularity === 'week' ? fillTemplate(labels.weekOf, { date }) : date;
  };
  const range = {
    from: buckets[0] ? periodOf(buckets[0]) : '',
    to: buckets[last] ? periodOf(buckets[last]) : '',
  };
  const legendLabel = (category: TrendCategory): string =>
    category === 'rest'
      ? fillTemplate(labels.restWith, {
          rest: labels.categories.rest,
          categories: REST_CATEGORIES.map((c) => labels.categories[c]).join(labels.listSeparator),
        })
      : labels.categories[category];

  const at = Math.min(point ?? last, last);
  const bucket = buckets[at];
  /** The chart and the slider have totals, which the note below them is about. */
  const timeNoteId = metric === 'minutes' ? noteId : undefined;
  const isUnknown = (streams: number, minutes: number) =>
    metric === 'minutes' && isUnknownTime(streams, minutes);
  /**
   * In the order of the bands, from top to bottom. A category whose time is unknown
   * is here too, even if it has no band.
   */
  const rows = bucket
    ? trends.categories.toReversed().flatMap((category) => {
        const streams = bucketCategoryValue(bucket, category, 'streams');
        const value = bucketCategoryValue(bucket, category, metric);
        const unknown = isUnknown(streams, value);
        return value > 0 || unknown ? [{ category, value, unknown }] : [];
      })
    : [];
  const total = bucket ? bucketTotal(bucket, metric) : 0;
  const totalUnknown = bucket ? isUnknown(bucket.total, total) : false;
  const hasGap = buckets.some((b) => isUnknown(b.total, b.totalMinutes));
  /**
   * Only some of a period's categories are unknown. A gap would hide the known ones, so
   * the unknown ones have no height there, and the note explains it.
   */
  const hasUnknownBand = buckets.some(
    (b) =>
      !isUnknown(b.total, b.totalMinutes) &&
      trends.categories.some((category) =>
        isUnknown(
          bucketCategoryValue(b, category, 'streams'),
          bucketCategoryValue(b, category, 'minutes'),
        ),
      ),
  );

  const choose = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const share = Math.max(0, Math.min(1, (event.clientX - box.left) / box.width));
    setPoint(Math.round(share * last));
    setOpen(true);
  };

  return (
    <figure className={className} data-testid="category-trends">
      <div className="flex flex-wrap justify-between gap-x-6 gap-y-2">
        <Toggle
          label={labels.granularityAria}
          options={GRANULARITIES}
          selected={granularity}
          names={labels.granularity}
          testId="trends-granularity"
          onSelect={(next) => {
            close();
            setGranularity(next);
            // The same place would be another date.
            setPoint(null);
          }}
        />
        <Toggle
          label={labels.metricAria}
          options={METRICS}
          selected={metric}
          names={labels.metric}
          testId="trends-metric"
          onSelect={(next) => {
            interruptPress();
            setMetric(next);
          }}
        />
      </div>

      {!hasChart || !bucket || !peak ? (
        <p className="py-8 text-center text-sm text-muted" data-testid="trends-empty">
          {buckets.length === 0
            ? labels.empty
            : last < 1
              ? labels.tooShort[granularity]
              : labels.noMinutes}
        </p>
      ) : (
        <>
          <p
            aria-hidden="true"
            className="mt-4 mb-3 text-muted text-xs"
            data-testid="trends-axis-unit"
          >
            {labels.axis[metric]}
          </p>
          <div
            className={cn('relative h-[260px] md:h-[380px]', AXIS, grouped && 'bg-page')}
            data-testid="trends-plot"
          >
            <div aria-hidden="true">
              {axis.ticks.toReversed().map((tick) => (
                <div
                  key={tick}
                  className="absolute inset-x-0 border-line border-t"
                  style={{ top: percent(1 - tick / axis.max) }}
                  data-testid="trends-tick"
                >
                  <span className="absolute right-full -translate-y-1/2 whitespace-nowrap pr-1.5 text-muted text-xs tabular-nums leading-none">
                    {axisNumber.format(tick)}
                  </span>
                </div>
              ))}
            </div>

            <svg
              role="img"
              aria-label={fillTemplate(labels.aria, {
                ...range,
                unit: labels.granularity[granularity],
                metric: labels.metric[metric],
                peak: periodOf(peak),
                value: formatValue(bucketTotal(peak, metric)),
              })}
              aria-describedby={timeNoteId}
              viewBox={`0 0 ${CHART_SIZE} ${CHART_SIZE}`}
              preserveAspectRatio="none"
              className="absolute inset-0 h-full w-full overflow-visible"
            >
              {bands.map(({ category, area }) => (
                <path
                  key={category}
                  d={area}
                  fill={colorOf(category, grouped)}
                  data-testid={`trends-band-${category}`}
                  {...(grouped
                    ? {}
                    : {
                        fillOpacity: 0.82,
                        stroke: colorOf(category, grouped),
                        strokeOpacity: 0.25,
                        strokeWidth: 0.5,
                        vectorEffect: 'non-scaling-stroke',
                      })}
                />
              ))}
              {grouped ? (
                <g
                  fill="none"
                  strokeLinecap="round"
                  className={cn(
                    '[stroke-width:1.5px]',
                    buckets.length > DENSE &&
                      'max-md:[stroke-width:0.5px] md:max-lg:[stroke-width:1px]',
                  )}
                >
                  {bands.map(({ category, separator }) => (
                    <path
                      key={category}
                      d={separator}
                      stroke={GROUP_SEPARATOR}
                      vectorEffect="non-scaling-stroke"
                      data-testid={`trends-separator-${category}`}
                    />
                  ))}
                  {bands
                    .filter(({ category }) => category === 'rest')
                    .map(({ category, outline }) => (
                      <path
                        key={category}
                        d={outline}
                        stroke={GROUP_OUTLINE}
                        vectorEffect="non-scaling-stroke"
                        data-testid="trends-outline"
                      />
                    ))}
                </g>
              ) : null}
            </svg>

            <input
              ref={slider}
              type="range"
              min={0}
              max={last}
              step={1}
              value={at}
              aria-label={labels.pointAria}
              aria-valuetext={fillTemplate(labels.pointValue, {
                period: periodOf(bucket),
                total: totalUnknown ? labels.unknownTime : formatValue(total),
                breakdown: rows
                  .map(({ category, value, unknown }) =>
                    fillTemplate(labels.pointItem, {
                      category: labels.categories[category],
                      value: unknown ? labels.unknownTime : formatValue(value),
                    }),
                  )
                  .join(labels.listSeparator),
              })}
              aria-describedby={timeNoteId}
              onChange={(event) => {
                interruptPress();
                setPoint(event.currentTarget.valueAsNumber);
                setOpen(true);
              }}
              onFocus={() => setOpen(true)}
              onBlur={() => {
                // A press takes focus away, which changes nothing while it's held.
                if (!press.current?.before) setOpen(false);
              }}
              data-testid="trends-slider"
              className="peer pointer-events-none absolute inset-0 m-0 h-full w-full opacity-0"
            />
            {/* The slider is invisible, so the chart shows its focus. */}
            <div
              data-testid="trends-focus"
              className="pointer-events-none absolute inset-0 peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-focus peer-focus-visible:outline-offset-4"
            />

            {open ? (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 border-white/50 border-l border-dashed"
                style={{ left: percent(at / last) }}
              >
                {bands.map(({ category, tops }) => {
                  const top = tops[at];
                  return top === null ? null : (
                    <span
                      key={category}
                      className="absolute -left-[3.5px] h-1.5 w-1.5 -translate-y-1/2 rounded-full border-[1.5px] bg-page"
                      style={{ top: percent(1 - top), borderColor: colorOf(category, grouped) }}
                    />
                  );
                })}
              </div>
            ) : null}

            {/* One element for the whole chart. The slider does the same for keyboards and
                screen readers. Scrolling the page and pinching to zoom are left to the browser,
                which then cancels the press. */}
            {/* biome-ignore lint/a11y/noStaticElementInteractions: the slider above is the accessible way to choose a point. */}
            {/* biome-ignore lint/a11y/useKeyWithClickEvents: the slider above handles the keyboard. */}
            <div
              ref={overlay}
              className="absolute inset-0 touch-pan-y touch-pinch-zoom"
              onPointerDown={(event) => {
                if (!event.isPrimary) {
                  // A second finger: this is a pinch, not a choice.
                  undoPress();
                } else if (isScreenReaderPress(event)) {
                  // Only its click matters.
                  press.current = { id: event.pointerId, before: null };
                } else {
                  press.current = {
                    id: event.pointerId,
                    before: { point, open: open && hasFocus() },
                  };
                  choose(event);
                }
              }}
              onPointerMove={(event) => {
                const { pointerId, pointerType, buttons } = event;
                const held = press.current?.before && press.current.id === pointerId;
                if (held || (pointerType !== 'touch' && buttons === 0)) choose(event);
              }}
              onPointerUp={(event) => {
                if (!press.current?.before || press.current.id !== event.pointerId) return;
                press.current.before = null;
                // A drag doesn't end in a click. A mouse waits for its click.
                if (event.pointerType !== 'mouse') focusSlider();
              }}
              // This never changes the point, so neither does a screen reader's click,
              // which may have no press, and then has no `detail`.
              onClick={(event) => {
                if (press.current || event.detail === 0) focusSlider();
              }}
              onPointerLeave={(event) => {
                // A touch always leaves when it ends. After a tap or a click, the slider
                // has focus.
                if (event.pointerType !== 'touch' && !hasFocus()) setOpen(false);
              }}
              data-testid="trends-overlay"
            />

            {open ? (
              <div
                aria-hidden="true"
                data-testid="trends-tooltip"
                className="pointer-events-none absolute top-0 z-20 w-48 -translate-x-1/2 rounded-lg border border-white/10 bg-[#15151f] px-3 py-2 text-xs shadow-xl"
                style={{ left: `clamp(6rem, ${percent(at / last)}, calc(100% - 6rem))` }}
              >
                <div className="mb-1 font-semibold text-white">{periodOf(bucket)}</div>
                <dl className="grid grid-cols-[auto_1fr_auto] items-center gap-x-2 gap-y-0.5">
                  {rows.map(({ category, value, unknown }) => (
                    <div key={category} className="contents">
                      <Swatch category={category} grouped={grouped} />
                      <dt className="text-muted">{labels.categories[category]}</dt>
                      <dd className="text-right text-white/90 tabular-nums">
                        {unknown ? '—' : formatValue(value)}
                      </dd>
                    </div>
                  ))}
                  <span className="mt-0.5 h-px" />
                  <dt className="mt-0.5 border-white/10 border-t pt-0.5 text-muted">
                    {labels.total}
                  </dt>
                  <dd className="mt-0.5 border-white/10 border-t pt-0.5 text-right font-semibold text-white tabular-nums">
                    {totalUnknown ? '—' : formatValue(total)}
                  </dd>
                </dl>
              </div>
            ) : null}
          </div>

          <div
            aria-hidden="true"
            className={cn('relative mt-2 h-[18px] text-muted text-xs tabular-nums', AXIS)}
            data-testid="trends-years"
          >
            {yearTicks.map(({ year, at: place, narrow, wide }) => (
              <span
                key={year}
                className={cn(
                  'absolute -translate-x-1/2',
                  !narrow && 'max-sm:hidden',
                  !wide && 'sm:hidden',
                )}
                style={{ left: percent(place) }}
              >
                {year}
              </span>
            ))}
          </div>

          <ul
            className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-sm"
            aria-label={labels.legendAria}
            data-testid="trends-legend"
          >
            {fromTop.map(({ category }) => (
              <li key={category} className="flex items-center gap-2">
                <Swatch category={category} grouped={grouped} />
                {legendLabel(category)}
              </li>
            ))}
          </ul>
          {timeNoteId ? (
            <p
              id={timeNoteId}
              className="mt-3 text-[13px] text-muted"
              data-testid="trends-time-note"
            >
              {labels.timeNote}
              {hasGap ? labels.gapNote : null}
              {hasUnknownBand ? labels.bandNote : null}
            </p>
          ) : null}
        </>
      )}

      {totals.length > 0 ? (
        <VisuallyHidden>
          <table>
            <caption>{fillTemplate(labels.tableCaption, range)}</caption>
            <thead>
              <tr>
                <th scope="col">{labels.colCategory}</th>
                <th scope="col">{labels.metric.streams}</th>
                <th scope="col">{labels.metric.minutes}</th>
              </tr>
            </thead>
            <tbody>
              {totals.map(({ category, streams, minutes }) => (
                <tr key={category}>
                  <th scope="row">{legendLabel(category)}</th>
                  <td>{formatValue(streams, 'streams')}</td>
                  <td>
                    {isUnknownTime(streams, minutes) ? (
                      <>
                        <span aria-hidden="true">—</span>
                        <span>{labels.unknownTime}</span>
                      </>
                    ) : (
                      formatValue(minutes, 'minutes')
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </VisuallyHidden>
      ) : null}
    </figure>
  );
}

/** Keeps its colour in forced-colours mode. In a group chart, it also has an outline. */
function Swatch({ category, grouped }: { category: TrendCategory; grouped: boolean }) {
  return (
    <span
      aria-hidden="true"
      className="box-border h-3 w-3 shrink-0 rounded-sm forced-color-adjust-none"
      style={{
        backgroundColor: colorOf(category, grouped),
        border: grouped ? `1.5px solid ${GROUP_OUTLINE}` : undefined,
      }}
    />
  );
}

/** The selected choice has a check mark, so it doesn't depend on colour. */
function Toggle<T extends string>({
  label,
  options,
  selected,
  names,
  testId,
  onSelect,
}: {
  label: string;
  options: readonly T[];
  selected: T;
  names: Record<T, string>;
  testId: string;
  onSelect: (option: T) => void;
}) {
  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label={label}>
      {options.map((option) => (
        <button
          key={option}
          type="button"
          onClick={() => onSelect(option)}
          aria-pressed={option === selected}
          data-testid={`${testId}-${option}`}
          className={cn(
            'inline-flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-control px-4 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2',
            option === selected ? 'bg-accent text-on-accent' : 'bg-inset text-ink hover:bg-line',
          )}
        >
          {option === selected ? <Icon name="check" /> : null}
          {names[option]}
        </button>
      ))}
    </div>
  );
}

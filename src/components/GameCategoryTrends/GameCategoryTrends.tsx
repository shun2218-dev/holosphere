'use client';

import { type PointerEvent, useMemo, useRef, useState } from 'react';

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
  REST_CATEGORIES,
  type TrendBucket,
  type TrendCategory,
} from '@/domain/tag/category-trends';
import { buildTrendBands, buildYearTicks, CHART_SIZE } from '@/domain/tag/trend-chart';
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
/** Grid lines, as shares of the height from the top. */
const GRID = [0, 0.25, 0.5, 0.75, 1];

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

const percent = (share: number) => `${(100 * share).toFixed(2)}%`;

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

  const trends = trendsByGranularity[granularity];
  const { buckets } = trends;
  const last = buckets.length - 1;
  const max = metric === 'streams' ? trends.maxTotalStreams : trends.maxTotalMinutes;

  const bands = useMemo(() => buildTrendBands(trends, metric), [trends, metric]);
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
  const axisMax = metric === 'minutes' ? max / 60 : max;
  // Short enough for the margin, and no number twice on a small scale.
  const axisNumber = new Intl.NumberFormat(locale, {
    notation: axisMax >= 100_000 ? 'compact' : 'standard',
    maximumFractionDigits: axisMax >= 100_000 || axisMax < 10 ? 1 : 0,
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
  /** In the order of the bands, from top to bottom. */
  const rows = bucket
    ? fromTop
        .map(({ category }) => ({ category, value: bucketCategoryValue(bucket, category, metric) }))
        .filter(({ value }) => value > 0)
    : [];

  const choose = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const share = Math.max(0, Math.min(1, (event.clientX - box.left) / box.width));
    setPoint(Math.round(share * last));
    setOpen(true);
  };
  /** With focus, the arrow keys go on from here, and moving on hides the details. */
  const focusSlider = () => slider.current?.focus({ preventScroll: true });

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
            setGranularity(next);
            // The same place would be another date.
            setPoint(null);
            setOpen(false);
          }}
        />
        <Toggle
          label={labels.metricAria}
          options={METRICS}
          selected={metric}
          names={labels.metric}
          testId="trends-metric"
          onSelect={setMetric}
        />
      </div>

      {bands.length === 0 || !bucket || !peak ? (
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
              {GRID.map((share) => (
                <div
                  key={share}
                  className="absolute inset-x-0 border-line border-t"
                  style={{ top: percent(share) }}
                >
                  <span className="absolute right-full -translate-y-1/2 whitespace-nowrap pr-2 text-muted text-xs tabular-nums leading-none">
                    {axisNumber.format(axisMax * (1 - share))}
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
                total: formatValue(bucketTotal(bucket, metric)),
                breakdown: rows
                  .map(({ category, value }) =>
                    fillTemplate(labels.pointItem, {
                      category: labels.categories[category],
                      value: formatValue(value),
                    }),
                  )
                  .join(labels.listSeparator),
              })}
              onChange={(event) => {
                setPoint(event.currentTarget.valueAsNumber);
                setOpen(true);
              }}
              onFocus={() => setOpen(true)}
              onBlur={() => setOpen(false)}
              onKeyDown={(event) => {
                if (event.key === 'Escape') setOpen(false);
              }}
              data-testid="trends-slider"
              className="peer pointer-events-none absolute inset-0 m-0 h-full w-full opacity-0"
            />
            {/* The slider is invisible, so the chart shows its focus. */}
            <div className="pointer-events-none absolute inset-0 peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-focus peer-focus-visible:outline-offset-4" />

            {open ? (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 border-white/50 border-l border-dashed"
                style={{ left: percent(at / last) }}
              >
                {bands.map(({ category, tops }) => (
                  <span
                    key={category}
                    className="absolute -left-[3.5px] h-1.5 w-1.5 -translate-y-1/2 rounded-full border-[1.5px] bg-page"
                    style={{
                      top: percent(1 - tops[at]),
                      borderColor: colorOf(category, grouped),
                    }}
                  />
                ))}
              </div>
            ) : null}

            {/* One element for the whole chart. The slider does the same for keyboards and
                screen readers. `pan-y` leaves scrolling the page to the browser. */}
            {/* biome-ignore lint/a11y/noStaticElementInteractions: the slider above is the accessible way to choose a point. */}
            {/* biome-ignore lint/a11y/useKeyWithClickEvents: the slider above handles the keyboard. */}
            <div
              className="absolute inset-0 touch-pan-y"
              onPointerDown={choose}
              onPointerMove={choose}
              onPointerUp={(event) => {
                // A drag doesn't end in a click.
                if (event.pointerType !== 'mouse') focusSlider();
              }}
              // After the press itself, which takes focus away.
              onClick={focusSlider}
              onPointerCancel={() => {
                // The browser took over to scroll the page.
                if (document.activeElement !== slider.current) setOpen(false);
              }}
              onPointerLeave={(event) => {
                if (event.pointerType === 'mouse' && document.activeElement !== slider.current) {
                  setOpen(false);
                }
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
                  {rows.map(({ category, value }) => (
                    <div key={category} className="contents">
                      <Swatch category={category} grouped={grouped} />
                      <dt className="text-muted">{labels.categories[category]}</dt>
                      <dd className="text-right text-white/90 tabular-nums">
                        {formatValue(value)}
                      </dd>
                    </div>
                  ))}
                  <span className="mt-0.5 h-px" />
                  <dt className="mt-0.5 border-white/10 border-t pt-0.5 text-muted">
                    {labels.total}
                  </dt>
                  <dd className="mt-0.5 border-white/10 border-t pt-0.5 text-right font-semibold text-white tabular-nums">
                    {formatValue(bucketTotal(bucket, metric))}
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
                  <td>{formatValue(minutes, 'minutes')}</td>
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
    <div className="flex gap-2" role="group" aria-label={label}>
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

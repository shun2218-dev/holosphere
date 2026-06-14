import { VisuallyHidden } from '@/components/ui/VisuallyHidden';
import type { EngagementBarsLayout } from '@/domain/analytics';
import type { Locale } from '@/i18n/config';
import type { Dictionary } from '@/i18n/types';

/**
 * Engagement-by-tag chart (UI_SPEC §3.5) — a Persona B, macro-dashboard view of
 * each game/theme's **median engagement density** across the roster. **Pure custom
 * SVG horizontal bars, no charting library** (the spec reserves Recharts for the
 * Phase 3 §3.6 trend charts), and a plain Server Component that renders the prebuilt
 * {@link EngagementBarsLayout} from `buildEngagementBars` — **zero client JS**.
 *
 * No-shaming guardrail (principle 1 / R1) — this is the most ranking-adjacent
 * surface, so the framing is strict: it ranks **tags/games, never talents**; it is
 * an **association**, not a leaderboard; each bar shows its `sampleSize` and the
 * published `minSampleSize` gate so a thinly-sampled tag is visibly caveated; and
 * the value is the **normalized** density `(likes + comments) / views`, never raw
 * counts. Density needs view metrics, so until the YouTube metrics sweep populates
 * `video_stats` the payload is empty and the encouraging empty state shows.
 *
 * a11y: the `<svg>` is `role="img"` with a summary label, backed by an `sr-only`
 * table (tag · density · streams) as the accessible source of truth; each bar also
 * carries a native `<title>` tooltip. No animation, so `prefers-reduced-motion` is
 * satisfied by construction.
 */
export type EngagementByTagLabels = Dictionary['engagementByTag'];

export interface EngagementByTagProps {
  /** Prebuilt bar geometry from `buildEngagementBars`, computed on the server. */
  layout: EngagementBarsLayout;
  /** ISO compute time of the snapshot, surfaced as "data as of …". */
  computedAt?: string | null;
  /** Locale-resolved strings. Defaults to English so the component stands alone. */
  labels?: EngagementByTagLabels;
  /** Active locale — drives `Intl` percent/number/date formatting. */
  locale?: Locale;
  className?: string;
}

const DEFAULT_LABELS: EngagementByTagLabels = {
  empty: 'No engagement data yet — bars appear once view, like, and comment counts are collected.',
  ariaLabel: 'Median engagement density by game; longer bars mean higher engagement.',
  tableCaption: 'Median engagement density by game or theme',
  colTag: 'Game / theme',
  colDensity: 'Median engagement density',
  colSample: 'Streams',
  sample: '{count} streams',
  minSampleNote: "Games with fewer than {min} streams aren't shown.",
  dataAsOf: 'Data as of {date}',
};

const ACCENT = '#e879f9'; // fuchsia-400, the brand accent

// SVG geometry — a fixed coordinate system scaled responsively via the viewBox.
const VIEW_W = 600;
const ROW_H = 46;
const BAR_H = 12;
const LABEL_Y = 14; // baseline of the tag/value text line within a row
const BAR_Y = 22; // top of the bar within a row
const SAMPLE_Y = 42; // baseline of the sample-size line within a row
const MIN_BAR = 3; // keep a sliver visible for a tiny-but-nonzero density
const MAX_LABEL_CHARS = 42; // truncate the SVG tag label; full tag is in the table + <title>

/** Replace `{token}` placeholders in a dictionary string. */
function fill(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, key) => String(vars[key] ?? ''));
}

function truncate(text: string): string {
  return text.length > MAX_LABEL_CHARS ? `${text.slice(0, MAX_LABEL_CHARS - 1)}…` : text;
}

export function EngagementByTag({
  layout,
  computedAt,
  labels = DEFAULT_LABELS,
  locale = 'en',
  className,
}: EngagementByTagProps) {
  const { bars, minSampleSize } = layout;

  if (bars.length === 0) {
    return (
      <figure className={className} data-testid="engagement-by-tag">
        <p className="py-8 text-center text-sm text-white/50" data-testid="engagement-empty">
          {labels.empty}
        </p>
      </figure>
    );
  }

  const percent = new Intl.NumberFormat(locale, {
    style: 'percent',
    maximumFractionDigits: 1,
  });
  const number = new Intl.NumberFormat(locale);
  const densityText = (value: number) => percent.format(value);
  const sampleText = (n: number) => fill(labels.sample, { count: number.format(n) });

  const viewH = bars.length * ROW_H;

  return (
    <figure className={className} data-testid="engagement-by-tag">
      <svg
        role="img"
        aria-label={labels.ariaLabel}
        viewBox={`0 0 ${VIEW_W} ${viewH}`}
        className="w-full"
        style={{ minWidth: 320 }}
        data-testid="engagement-by-tag-svg"
      >
        <title>{labels.ariaLabel}</title>
        {bars.map((bar, i) => {
          const top = i * ROW_H;
          const fillW = Math.max(MIN_BAR, bar.fraction * VIEW_W);
          return (
            <g key={bar.tag} data-testid={`engagement-bar-${bar.tag}`}>
              <title>{`${bar.tag} — ${densityText(bar.medianDensity)} · ${sampleText(bar.sampleSize)}`}</title>
              <text x={0} y={top + LABEL_Y} fontSize={13} fill="rgba(255,255,255,0.85)">
                {truncate(bar.tag)}
              </text>
              <text
                x={VIEW_W}
                y={top + LABEL_Y}
                textAnchor="end"
                fontSize={13}
                fontWeight={600}
                fill="#ffffff"
                className="tabular-nums"
              >
                {densityText(bar.medianDensity)}
              </text>
              <rect
                x={0}
                y={top + BAR_Y}
                width={VIEW_W}
                height={BAR_H}
                rx={6}
                fill="rgba(255,255,255,0.08)"
              />
              <rect
                x={0}
                y={top + BAR_Y}
                width={fillW}
                height={BAR_H}
                rx={6}
                fill={ACCENT}
                fillOpacity={0.85}
              />
              <text x={0} y={top + SAMPLE_Y} fontSize={10} fill="rgba(255,255,255,0.4)">
                {sampleText(bar.sampleSize)}
              </text>
            </g>
          );
        })}
      </svg>

      <VisuallyHidden>
        <table>
          <caption>{labels.tableCaption}</caption>
          <thead>
            <tr>
              <th scope="col">{labels.colTag}</th>
              <th scope="col">{labels.colDensity}</th>
              <th scope="col">{labels.colSample}</th>
            </tr>
          </thead>
          <tbody>
            {bars.map((bar) => (
              <tr key={bar.tag}>
                <th scope="row">{bar.tag}</th>
                <td>{densityText(bar.medianDensity)}</td>
                <td>{number.format(bar.sampleSize)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </VisuallyHidden>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs text-white/40">
        {minSampleSize > 0 && (
          <p data-testid="engagement-min-sample">
            {fill(labels.minSampleNote, { min: minSampleSize })}
          </p>
        )}
        {computedAt && (
          <p data-testid="engagement-as-of">
            {fill(labels.dataAsOf, {
              date: new Intl.DateTimeFormat(locale, {
                year: 'numeric',
                month: 'short',
                day: 'numeric',
              }).format(new Date(computedAt)),
            })}
          </p>
        )}
      </div>
    </figure>
  );
}

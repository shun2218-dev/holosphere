'use client';

import { useMemo, useRef, useState } from 'react';

import { STREAM_CATEGORIES } from '@/domain/tag/tags';
import {
  buildTimeline,
  collectTags,
  filterStreamsByTags,
  type Granularity,
  type TimeBucket,
} from '@/domain/timeline';
import { type TimelineWire, unpackTimelineStreams } from '@/domain/timeline-wire';

const CATEGORY_SET = new Set<string>(STREAM_CATEGORIES);

export interface StreamTimelineProps {
  /**
   * Packed stream projection (see `packTimelineStreams`). The timeline's
   * interactive filtering needs per-stream data, but shipping raw `Stream` rows
   * here once bloated the prerendered page to ~26MB — only the packed minimal
   * fields cross the server/client boundary.
   */
  wire: TimelineWire;
  initialGranularity?: Granularity;
  className?: string;
}

const GRANULARITIES: Granularity[] = ['day', 'week', 'month', 'year'];

/** Full, year-bearing label for the hover card (the axis omits the year). */
function formatBucketTitle(key: string, granularity: Granularity): string {
  if (granularity === 'week') return `Week of ${key}`;
  return key; // day "2024-03-15", month "2024-03", year "2024"
}

/**
 * Tag-filterable activity timeline. Bucketing and filtering are delegated to the
 * pure timeline functions; this component owns only the interactive controls
 * (granularity + tag chips) and the bar rendering. Each bar splits solo vs
 * collaboration streams.
 */
export function StreamTimeline({
  wire,
  initialGranularity = 'month',
  className,
}: StreamTimelineProps) {
  const [granularity, setGranularity] = useState<Granularity>(initialGranularity);
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [tagsExpanded, setTagsExpanded] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<{ bucket: TimeBucket; x: number } | null>(null);

  const streams = useMemo(() => unpackTimelineStreams(wire), [wire]);
  const allTags = useMemo(() => collectTags(streams), [streams]);
  // Surface the controlled-vocabulary categories first (the primary filter axis),
  // then the long alphabetical tail of specific sub-tags. `collectTags` already
  // returns the tail sorted, so we only need to lift the categories to the front.
  const orderedTags = useMemo(() => {
    const categories = STREAM_CATEGORIES.filter((c) => allTags.includes(c));
    const rest = allTags.filter((t) => !CATEGORY_SET.has(t));
    return [...categories, ...rest];
  }, [allTags]);
  const filtered = useMemo(
    () => filterStreamsByTags(streams, selectedTags),
    [streams, selectedTags],
  );
  const timeline = useMemo(() => buildTimeline(filtered, granularity), [filtered, granularity]);

  const toggleTag = (tag: string) => {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag],
    );
  };

  // Position a single hover card over the hovered bar. Measured against the
  // wrapper (not the scroll box) and clamped so the fixed-width card stays inside
  // the chart regardless of how far the row is scrolled.
  const showTooltip = (bucket: TimeBucket, bar: HTMLElement) => {
    const container = containerRef.current;
    if (!container) return;
    const barRect = bar.getBoundingClientRect();
    const half = 88; // half the card's width (w-44 = 11rem = 176px)
    const raw = barRect.left - container.getBoundingClientRect().left + barRect.width / 2;
    setHover({
      bucket,
      x: Math.max(half, Math.min(container.clientWidth - half, raw)),
    });
  };

  return (
    <section
      className={className}
      aria-label="Stream activity timeline"
      data-testid="stream-timeline"
    >
      <div
        className="mb-4 flex flex-wrap items-center gap-2"
        role="group"
        aria-label="Bucket granularity"
      >
        {GRANULARITIES.map((g) => (
          <button
            key={g}
            type="button"
            onClick={() => setGranularity(g)}
            aria-pressed={granularity === g}
            className={`rounded-full px-3 py-1 text-sm capitalize transition ${
              granularity === g
                ? 'bg-white text-black'
                : 'bg-white/10 text-white/70 hover:bg-white/20'
            }`}
          >
            {g}
          </button>
        ))}
      </div>

      <div className="mb-4">
        <div className="mb-1.5 flex items-center justify-between text-xs text-white/50">
          <span>
            Filter by tag
            {selectedTags.length > 0 && (
              <span className="text-fuchsia-300"> · {selectedTags.length} selected</span>
            )}
          </span>
          <span className="flex items-center gap-2">
            {selectedTags.length > 0 && (
              <button
                type="button"
                onClick={() => setSelectedTags([])}
                className="rounded px-1.5 py-0.5 text-white/50 transition hover:bg-white/10 hover:text-white/80"
              >
                Clear
              </button>
            )}
            {orderedTags.length > 0 && (
              <button
                type="button"
                onClick={() => setTagsExpanded((v) => !v)}
                aria-expanded={tagsExpanded}
                className="rounded px-1.5 py-0.5 text-white/50 transition hover:bg-white/10 hover:text-white/80"
              >
                {tagsExpanded ? 'Show less' : `Show all ${orderedTags.length}`}
              </button>
            )}
          </span>
        </div>
        {/* Capped, scrollable chip area so a large tag set never crowds out the
            graph — the orbit is the primary view. Categories are lifted to the
            front so the most useful filters are visible without scrolling. */}
        <div
          className="flex flex-wrap gap-2 overflow-y-auto pr-1 transition-[max-height] duration-200"
          style={{
            maxHeight: tagsExpanded ? '16rem' : '4.5rem',
            scrollbarWidth: 'thin',
            scrollbarColor: 'rgba(255,255,255,0.25) transparent',
          }}
          role="group"
          aria-label="Filter by tag"
        >
          {orderedTags.map((tag) => {
            const active = selectedTags.includes(tag);
            const isCategory = CATEGORY_SET.has(tag);
            return (
              <button
                key={tag}
                type="button"
                onClick={() => toggleTag(tag)}
                aria-pressed={active}
                data-testid={`tag-${tag}`}
                className={`h-fit rounded-full px-2.5 py-1 text-xs transition ${
                  active
                    ? 'bg-fuchsia-500 text-white'
                    : isCategory
                      ? 'bg-white/10 text-white/80 ring-1 ring-inset ring-white/20 hover:bg-white/20'
                      : 'bg-white/10 text-white/60 hover:bg-white/20'
                }`}
              >
                #{tag}
              </button>
            );
          })}
        </div>
      </div>

      {timeline.buckets.length === 0 ? (
        <p className="py-8 text-center text-sm text-white/50" data-testid="timeline-empty">
          No stream activity to display.
        </p>
      ) : (
        // `relative` wrapper holds the scroll area *and* the hover card; the card
        // lives outside the scroll box so it isn't clipped by the overflow.
        <div className="relative" ref={containerRef}>
          {/* Scroll container: once the dataset grew, a fixed `flex-1` row of bars
              overflowed the card sideways (flex gaps can't shrink). Bars keep a
              minimum width and the row scrolls horizontally instead of spilling
              out; with few buckets `flex-1` still lets them fill the width. */}
          <div
            className="overflow-x-auto pb-1"
            style={{
              scrollbarWidth: 'thin',
              scrollbarColor: 'rgba(255,255,255,0.25) transparent',
            }}
          >
            <ul
              className="flex h-48 items-stretch gap-1"
              // A labeled list (not role="img") so each bucket's aria-label is
              // individually announced rather than collapsed into one graphic.
              aria-label={`Stream activity: ${filtered.length} streams across ${timeline.buckets.length} ${granularity} buckets`}
            >
              {timeline.buckets.map((bucket) => {
                const heightPct =
                  timeline.maxTotal === 0 ? 0 : (bucket.total / timeline.maxTotal) * 100;
                const collabPct = bucket.total === 0 ? 0 : (bucket.collab / bucket.total) * 100;
                const isHovered = hover?.bucket.key === bucket.key;
                // The axis has no year; mark each January with the year (instead of
                // the month number) so the timeline reads chronologically without a
                // year on every bar. Full date lives in the hover card.
                const isYearMarker = granularity === 'month' && bucket.key.endsWith('-01');
                const axisLabel =
                  granularity === 'year'
                    ? bucket.key
                    : isYearMarker
                      ? bucket.key.slice(0, 4)
                      : bucket.key.slice(5);
                return (
                  <li
                    key={bucket.key}
                    className="group flex h-full min-w-[1.75rem] flex-1 flex-col"
                    data-testid={`bucket-${bucket.key}`}
                    aria-label={`${bucket.key}: ${bucket.total} streams (${bucket.collab} collab, ${bucket.solo} solo)`}
                    onMouseEnter={(event) => showTooltip(bucket, event.currentTarget)}
                    onMouseLeave={() => setHover(null)}
                  >
                    {/* Bar grows in the space above the label so a full-height bar
                        never pushes the label out and triggers a vertical scrollbar. */}
                    <div className="flex flex-1 items-end">
                      <div
                        className={`w-full overflow-hidden rounded-t transition-colors ${
                          isHovered ? 'bg-white/30' : 'bg-white/15'
                        }`}
                        style={{ height: `${heightPct}%` }}
                      >
                        <div className="bg-fuchsia-500" style={{ height: `${collabPct}%` }} />
                      </div>
                    </div>
                    <span
                      className={`mt-1 truncate text-center text-[10px] ${
                        isYearMarker ? 'font-semibold text-white/70' : 'text-white/40'
                      }`}
                    >
                      {axisLabel}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>

          {/* Hover card: the full date (with year — the axis omits it) and exact
              counts, since there's no y-axis to read values off. Decorative; the
              same data is in each bar's aria-label. Clamped so it never spills
              past the card edge. */}
          {hover && (
            <div
              aria-hidden="true"
              data-testid="bucket-tooltip"
              className="pointer-events-none absolute top-0 z-20 w-44 -translate-x-1/2 rounded-lg border border-white/10 bg-[#15151f] px-3 py-2 text-xs shadow-xl"
              style={{ left: hover.x }}
            >
              <div className="mb-1 font-semibold text-white">
                {formatBucketTitle(hover.bucket.key, granularity)}
              </div>
              <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-0.5">
                <dt className="text-white/50">Total</dt>
                <dd className="text-right tabular-nums text-white/90">{hover.bucket.total}</dd>
                <dt className="text-fuchsia-300">Collab</dt>
                <dd className="text-right tabular-nums text-fuchsia-200">{hover.bucket.collab}</dd>
                <dt className="text-white/50">Solo</dt>
                <dd className="text-right tabular-nums text-white/90">{hover.bucket.solo}</dd>
              </dl>
            </div>
          )}
        </div>
      )}

      <div className="mt-3 flex items-center gap-4 text-xs text-white/60">
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rounded-sm bg-fuchsia-500" /> Collab
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rounded-sm bg-white/15" /> Solo
        </span>
      </div>
    </section>
  );
}

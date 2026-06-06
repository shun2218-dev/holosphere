'use client';

import { useMemo, useState } from 'react';

import type { Stream } from '@/domain/types';
import {
  buildTimeline,
  collectTags,
  filterStreamsByTags,
  type Granularity,
} from '@/domain/timeline';

export interface StreamTimelineProps {
  streams: Stream[];
  initialGranularity?: Granularity;
  className?: string;
}

const GRANULARITIES: Granularity[] = ['day', 'week', 'month'];

/**
 * Tag-filterable activity timeline. Bucketing and filtering are delegated to the
 * pure timeline functions; this component owns only the interactive controls
 * (granularity + tag chips) and the bar rendering. Each bar splits solo vs
 * collaboration streams.
 */
export function StreamTimeline({ streams, initialGranularity = 'week', className }: StreamTimelineProps) {
  const [granularity, setGranularity] = useState<Granularity>(initialGranularity);
  const [selectedTags, setSelectedTags] = useState<string[]>([]);

  const allTags = useMemo(() => collectTags(streams), [streams]);
  const filtered = useMemo(() => filterStreamsByTags(streams, selectedTags), [streams, selectedTags]);
  const timeline = useMemo(() => buildTimeline(filtered, granularity), [filtered, granularity]);

  const toggleTag = (tag: string) => {
    setSelectedTags((prev) => (prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]));
  };

  return (
    <section className={className} aria-label="Stream activity timeline" data-testid="stream-timeline">
      <div className="mb-4 flex flex-wrap items-center gap-2" role="group" aria-label="Bucket granularity">
        {GRANULARITIES.map((g) => (
          <button
            key={g}
            type="button"
            onClick={() => setGranularity(g)}
            aria-pressed={granularity === g}
            className={`rounded-full px-3 py-1 text-sm capitalize transition ${
              granularity === g ? 'bg-white text-black' : 'bg-white/10 text-white/70 hover:bg-white/20'
            }`}
          >
            {g}
          </button>
        ))}
      </div>

      <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Filter by tag">
        {allTags.map((tag) => {
          const active = selectedTags.includes(tag);
          return (
            <button
              key={tag}
              type="button"
              onClick={() => toggleTag(tag)}
              aria-pressed={active}
              data-testid={`tag-${tag}`}
              className={`rounded-full px-2.5 py-1 text-xs transition ${
                active ? 'bg-fuchsia-500 text-white' : 'bg-white/10 text-white/60 hover:bg-white/20'
              }`}
            >
              #{tag}
            </button>
          );
        })}
      </div>

      {timeline.buckets.length === 0 ? (
        <p className="py-8 text-center text-sm text-white/50" data-testid="timeline-empty">
          No stream activity to display.
        </p>
      ) : (
        <ul
          className="flex h-48 items-end gap-1.5"
          // A labeled list (not role="img") so each bucket's aria-label is
          // individually announced rather than collapsed into one graphic.
          aria-label={`Stream activity: ${filtered.length} streams across ${timeline.buckets.length} ${granularity} buckets`}
        >
          {timeline.buckets.map((bucket) => {
            const heightPct = timeline.maxTotal === 0 ? 0 : (bucket.total / timeline.maxTotal) * 100;
            const collabPct = bucket.total === 0 ? 0 : (bucket.collab / bucket.total) * 100;
            return (
              <li
                key={bucket.key}
                className="group relative flex h-full flex-1 flex-col justify-end"
                data-testid={`bucket-${bucket.key}`}
                aria-label={`${bucket.key}: ${bucket.total} streams (${bucket.collab} collab, ${bucket.solo} solo)`}
              >
                <div
                  className="w-full overflow-hidden rounded-t bg-white/15"
                  style={{ height: `${heightPct}%` }}
                >
                  <div className="bg-fuchsia-500" style={{ height: `${collabPct}%` }} />
                </div>
                <span className="mt-1 truncate text-center text-[10px] text-white/40">{bucket.key.slice(5)}</span>
              </li>
            );
          })}
        </ul>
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

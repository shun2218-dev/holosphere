'use client';

import Link from 'next/link';
import { useId, useState } from 'react';

import { MORE_BUTTON, SECTION_HEADING, SECTION_LEAD } from '@/components/ui/type-scale';
import { VideoArt } from '@/components/VideoArt/VideoArt';
import { talentNameColor } from '@/domain/talent/talent-theme';
import type { TalentRef, VideoRef } from '@/domain/view/refs';
import type { Locale } from '@/i18n/config';
import type { Dictionary } from '@/i18n/types';
import { cn } from '@/utils/cn';
import { formatCount } from '@/utils/format';
import { fillTemplate } from '@/utils/template';

export type NearMilestoneVideosLabels = Dictionary['activity']['milestones'];

/** One `predictions` entry with the refs it is shown through. */
export interface NearMilestoneVideo {
  video: VideoRef;
  talent: TalentRef;
  /** The next round number of views it is heading for. */
  targetMilestone: number;
  /** The soonest honest estimate, in days from now: the low end. 0 or less: any time now. */
  etaDaysSoonest: number;
  /** The latest honest estimate, in days from now: the high end. Always more than 0. */
  etaDaysLatest: number;
}

export interface NearMilestoneVideosProps {
  /** Soonest first, as the nightly job ordered them. */
  rows: readonly NearMilestoneVideo[];
  labels: NearMilestoneVideosLabels;
  locale: Locale;
  className?: string;
}

/** Two rows of three before 「すべて見る」. */
const FIRST_TILES = 6;

// Keep the number small and the unit honest: days up to two weeks, then weeks, then months.
const DAYS_MAX = 14;
const WEEKS_MAX = 84;
const DAYS_PER_WEEK = 7;
const DAYS_PER_MONTH = 30;

/**
 * 「あと約1日」, 「あと1〜3日」, 「あと3週間以内」: the range counted from now
 * (`etaFromNow`), coarsened with distance, and never 0 or a single exact date. When the
 * soonest end is 0 or past, or under one of the chosen unit, the range would have to
 * start at 1 and overstate it (2 to 15 days is not 「1〜3週間」), so it says 「以内」.
 */
export function formatEta(
  soonest: number,
  latest: number,
  labels: NearMilestoneVideosLabels,
): string {
  let low: number;
  let high: number;
  let units: [string, string];
  if (latest <= DAYS_MAX) {
    // The soonest end already reached (counted from now, see `etaFromNow`): it may be
    // there any time, so 「あと2日以内」 rather than a range starting at 1.
    if (soonest <= 0) {
      const within = Math.max(1, Math.ceil(latest));
      return fillTemplate(labels.etaWithin, {
        high: within,
        unit: within === 1 ? labels.unitDay : labels.unitDays,
      });
    }
    // Days are fine-grained enough: under a day reads as about a day.
    low = Math.max(1, Math.round(soonest));
    high = Math.max(low, Math.round(latest));
    units = [labels.unitDay, labels.unitDays];
  } else {
    const days = latest <= WEEKS_MAX ? DAYS_PER_WEEK : DAYS_PER_MONTH;
    units =
      latest <= WEEKS_MAX
        ? [labels.unitWeek, labels.unitWeeks]
        : [labels.unitMonth, labels.unitMonths];
    low = Math.floor(soonest / days);
    high = Math.max(1, Math.ceil(latest / days));
    if (low < 1) {
      return fillTemplate(labels.etaWithin, { high, unit: high === 1 ? units[0] : units[1] });
    }
    high = Math.max(low, high);
  }
  const unit = high === 1 ? units[0] : units[1];
  return low === high
    ? fillTemplate(labels.etaSingle, { value: high, unit })
    : fillTemplate(labels.etaRange, { low, high, unit });
}

/**
 * 「もうすぐ大台」 (#419): videos heading for a milestone of 100万 views or more (#542),
 * as pictures in three columns (a sideways scroller on phones), each with 「100万回まで
 * あと約1日」. The estimate is the range the nightly job computed from the recent
 * trend, coarsened with distance and never shown as an exact date.
 */
export function NearMilestoneVideos({ rows, labels, locale, className }: NearMilestoneVideosProps) {
  const headingId = useId();
  const [showAll, setShowAll] = useState(false);
  const shown = showAll ? rows : rows.slice(0, FIRST_TILES);

  return (
    <section aria-labelledby={headingId} className={className} data-testid="near-milestone-videos">
      <h2 id={headingId} className={SECTION_HEADING}>
        {labels.heading}
      </h2>

      {rows.length === 0 ? (
        <p className="mt-4 text-muted" data-testid="near-milestone-videos-empty">
          {labels.empty}
        </p>
      ) : (
        <>
          <p className={cn(SECTION_LEAD, 'mt-3 md:mt-3.5')}>{labels.lead}</p>
          {/* A scroller on phones runs to the page's edges, then lines up with the text. */}
          <ul
            aria-label={labels.listAria}
            className="-mx-5 mt-6 flex snap-x snap-mandatory scroll-px-5 gap-4 overflow-x-auto px-5 pb-2 md:mx-0 md:mt-7 md:grid md:grid-cols-3 md:gap-x-7 md:gap-y-9 md:overflow-visible md:px-0 md:pb-0"
          >
            {shown.map((row) => (
              <MilestoneTile key={row.video.id} row={row} labels={labels} locale={locale} />
            ))}
          </ul>
          <p className="mt-2 text-muted text-xs md:hidden">{labels.scrollHint}</p>
          <p className="mt-3 flex flex-wrap items-center gap-x-4 md:mt-5">
            {!showAll && rows.length > FIRST_TILES ? (
              <button
                type="button"
                onClick={() => setShowAll(true)}
                className={MORE_BUTTON}
                data-testid="near-milestone-videos-show-all"
              >
                {fillTemplate(labels.showAll, { count: rows.length })}
              </button>
            ) : null}
            <span className="text-muted text-xs md:text-[13px]">{labels.note}</span>
          </p>
        </>
      )}
    </section>
  );
}

function MilestoneTile({
  row,
  labels,
  locale,
}: {
  row: NearMilestoneVideo;
  labels: NearMilestoneVideosLabels;
  locale: Locale;
}) {
  const eta = formatEta(row.etaDaysSoonest, row.etaDaysLatest, labels);
  return (
    <li
      // The title's link covers the tile, so the picture opens the video too; the name's
      // link sits above it.
      className="relative w-[min(78vw,300px)] shrink-0 snap-start md:w-auto"
      data-testid={`near-milestone-tile-${row.video.id}`}
    >
      <VideoArt videoId={row.video.id} shape="wide" size="lg" />
      <p className="mt-3 flex flex-wrap items-baseline gap-x-2">
        <span className="font-light text-[30px] text-accent leading-tight tracking-[-0.02em] md:text-[34px]">
          {fillTemplate(labels.target, { target: formatCount(row.targetMilestone, locale) })}
        </span>
        <span className="text-sm" data-testid={`near-milestone-eta-${row.video.id}`}>
          {fillTemplate(labels.until, { eta })}
        </span>
      </p>
      <p className="mt-1 text-[13px]">
        {row.talent.href ? (
          <Link
            href={row.talent.href}
            style={{ color: talentNameColor(row.talent.color) ?? undefined }}
            className="relative z-10 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus"
          >
            {row.talent.name}
          </Link>
        ) : (
          <span style={{ color: talentNameColor(row.talent.color) ?? undefined }}>
            {row.talent.name}
          </span>
        )}
      </p>
      <a
        href={row.video.watchUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="line-clamp-2 text-sm leading-[1.55] [overflow-wrap:anywhere] after:absolute after:inset-0 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus"
        data-testid={`near-milestone-link-${row.video.id}`}
      >
        {row.video.title}
      </a>
    </li>
  );
}

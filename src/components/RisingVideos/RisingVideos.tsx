'use client';

import Link from 'next/link';
import { type KeyboardEvent, useId, useRef, useState } from 'react';

import { MORE_BUTTON, SECTION_HEADING } from '@/components/ui/type-scale';
import { VideoArt } from '@/components/VideoArt/VideoArt';
import { talentNameColor } from '@/domain/talent/talent-theme';
import type { TalentRef, VideoRef } from '@/domain/view/refs';
import type { Locale } from '@/i18n/config';
import type { Dictionary } from '@/i18n/types';
import { cn } from '@/utils/cn';
import { splitCount } from '@/utils/format';
import { fillTemplate } from '@/utils/template';

export type RisingVideosLabels = Dictionary['activity']['rising'];

/** A video from the `now_rising` snapshot, in its order. */
export interface RisingVideoRow {
  video: VideoRef;
  talent: TalentRef;
  /** Views gained per day between the two most recent readings. */
  viewsPerDay: number;
}

/** A video from the `comebacks` snapshot, in its order. */
export interface ComebackVideoRow extends RisingVideoRow {
  /** How many times its usual pace it is moving now. */
  surgeRatio: number;
  /** How old it was at the latest reading. */
  ageDays: number;
}

export interface RisingVideosProps {
  /** Fastest first against each talent's own pace, at most 20. */
  recent: readonly RisingVideoRow[];
  /** The biggest jump over their own usual pace first. */
  comebacks: readonly ComebackVideoRow[];
  labels: RisingVideosLabels;
  locale: Locale;
  className?: string;
}

/** Rows shown before 「20本まで見る」. */
const FIRST_ROWS = 5;

type Tab = 'recent' | 'comeback';
const TABS: readonly Tab[] = ['recent', 'comeback'];

const DAYS_PER_YEAR = 365;
const DAYS_PER_MONTH = 30;

/** 「3年前」, 「2 months ago」: coarse, because the point is that the video is old. */
function formatAge(ageDays: number, locale: Locale): string {
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'always' });
  const text =
    ageDays >= DAYS_PER_YEAR
      ? rtf.format(-Math.round(ageDays / DAYS_PER_YEAR), 'year')
      : ageDays >= DAYS_PER_MONTH
        ? rtf.format(-Math.round(ageDays / DAYS_PER_MONTH), 'month')
        : rtf.format(-Math.max(1, Math.round(ageDays)), 'day');
  // `Intl` writes 「2 年前」; Japanese text has no space after a number.
  return locale === 'ja' ? text.replace(/(\d)\s+/g, '$1') : text;
}

/** `60` for a big surge, `3.4` for a modest one. */
function formatMultiple(value: number, locale: Locale): string {
  return new Intl.NumberFormat(locale, { maximumFractionDigits: value >= 10 ? 0 : 1 }).format(
    value,
  );
}

/**
 * 「いま伸びている動画」 (#419): the videos picking up fastest, in two tabs. 「最近の
 * 動画」 is the `now_rising` board, ranked against each talent's own usual pace, never
 * by channel size (UI_SPEC principle 1). 「昔の動画がまた伸びている」 is the `comebacks`
 * board, with how many times its usual pace each video is moving.
 *
 * The rate is per day, from the two latest readings (taken twice a day), so it says
 * 「1日あたり」 rather than claiming a live count. Titles open the video on YouTube;
 * names open the talent's page.
 */
export function RisingVideos({ recent, comebacks, labels, locale, className }: RisingVideosProps) {
  const id = useId();
  const [tab, setTab] = useState<Tab>('recent');
  const [expanded, setExpanded] = useState<Record<Tab, boolean>>({
    recent: false,
    comeback: false,
  });
  const tabRefs = useRef<Record<Tab, HTMLButtonElement | null>>({ recent: null, comeback: null });

  const rows: readonly (RisingVideoRow | ComebackVideoRow)[] =
    tab === 'recent' ? recent : comebacks;
  const shown = expanded[tab] ? rows : rows.slice(0, FIRST_ROWS);

  const tabLabel = (t: Tab) => (t === 'recent' ? labels.tabRecent : labels.tabComeback);
  const onTabKey = (event: KeyboardEvent<HTMLButtonElement>) => {
    // Two tabs: the arrows move to the other one, Home and End to the first and last.
    let next: Tab;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      next = tab === 'recent' ? 'comeback' : 'recent';
    } else if (event.key === 'Home') {
      next = TABS[0];
    } else if (event.key === 'End') {
      next = TABS[TABS.length - 1];
    } else {
      return;
    }
    event.preventDefault();
    setTab(next);
    tabRefs.current[next]?.focus();
  };

  return (
    <section aria-labelledby={`${id}-heading`} className={className} data-testid="rising-videos">
      <h2 id={`${id}-heading`} className={SECTION_HEADING}>
        {labels.heading}
      </h2>

      <div
        role="tablist"
        aria-label={labels.tablistAria}
        className="mt-4 flex flex-wrap gap-x-7 md:mt-5"
      >
        {TABS.map((t) => (
          <button
            key={t}
            ref={(element) => {
              tabRefs.current[t] = element;
            }}
            type="button"
            role="tab"
            id={`${id}-tab-${t}`}
            aria-selected={tab === t}
            aria-controls={`${id}-panel`}
            tabIndex={tab === t ? 0 : -1}
            onClick={() => setTab(t)}
            onKeyDown={onTabKey}
            data-testid={`rising-tab-${t}`}
            className={cn(
              'min-h-11 text-[15px] hover:text-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus md:text-base',
              tab === t && 'text-accent underline decoration-1 underline-offset-8',
            )}
          >
            {tabLabel(t)}
          </button>
        ))}
      </div>

      <div
        role="tabpanel"
        id={`${id}-panel`}
        aria-labelledby={`${id}-tab-${tab}`}
        data-testid={`rising-panel-${tab}`}
      >
        <p className="mt-2 text-muted text-xs md:mt-3 md:text-[13px]">
          {tab === 'recent' ? labels.recentNote : labels.comebackNote}
        </p>

        {rows.length === 0 ? (
          <p className="mt-5 text-muted" data-testid="rising-empty">
            {tab === 'recent' ? labels.emptyRecent : labels.emptyComeback}
          </p>
        ) : (
          <ol className="mt-2">
            {shown.map((row, index) => (
              <RisingRow
                key={row.video.id}
                row={row}
                rank={index + 1}
                labels={labels}
                locale={locale}
              />
            ))}
          </ol>
        )}

        {!expanded[tab] && rows.length > FIRST_ROWS ? (
          <button
            type="button"
            onClick={() => setExpanded((current) => ({ ...current, [tab]: true }))}
            className={cn(MORE_BUTTON, 'mt-3')}
            data-testid="rising-show-more"
          >
            {fillTemplate(labels.showMore, { count: rows.length })}
          </button>
        ) : null}
      </div>
    </section>
  );
}

function RisingRow({
  row,
  rank,
  labels,
  locale,
}: {
  row: RisingVideoRow | ComebackVideoRow;
  rank: number;
  labels: RisingVideosLabels;
  locale: Locale;
}) {
  const views = splitCount(row.viewsPerDay, locale);
  const surge =
    'surgeRatio' in row
      ? fillTemplate(labels.surge, { multiple: formatMultiple(row.surgeRatio, locale) })
      : null;
  const age =
    'ageDays' in row ? fillTemplate(labels.age, { ago: formatAge(row.ageDays, locale) }) : null;
  const nameStyle = { color: talentNameColor(row.talent.color) ?? undefined };
  const rankText = fillTemplate(labels.rank, { rank });
  const figure = (
    <>
      {views.number}
      {views.suffix}
      <span className="text-[13px]">{labels.viewsUnit}</span>
    </>
  );

  return (
    // The title's link covers the whole row, so the picture opens the video too; the
    // name's link sits above it.
    <li className="relative border-line border-t" data-testid={`rising-row-${row.video.id}`}>
      <div className="flex items-start gap-3.5 py-3 md:grid md:grid-cols-[36px_176px_minmax(0,1fr)_150px] md:items-center md:gap-5 md:py-3.5">
        <span
          aria-hidden="true"
          className="hidden font-light text-[28px] text-muted tabular-nums md:block"
        >
          {rankText}
        </span>
        <span className="w-[136px] shrink-0 md:w-auto">
          <VideoArt videoId={row.video.id} shape="wide" size="sm" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[13px] leading-snug">
            <span className="text-muted md:hidden">
              {rankText}
              {labels.rankSeparator}
            </span>
            {row.talent.href ? (
              <Link
                href={row.talent.href}
                style={nameStyle}
                className="relative z-10 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus"
              >
                {row.talent.name}
              </Link>
            ) : (
              <span style={nameStyle}>{row.talent.name}</span>
            )}
            {age ? (
              <span className="text-muted">
                {labels.rankSeparator}
                {age}
              </span>
            ) : null}
          </p>
          <a
            href={row.video.watchUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="line-clamp-2 font-medium text-[15px] leading-[1.55] [overflow-wrap:anywhere] after:absolute after:inset-0 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus"
            data-testid={`rising-link-${row.video.id}`}
          >
            {row.video.title}
          </a>
          <p className="mt-0.5 text-[13px] tabular-nums md:hidden">
            {figure}
            <span className="text-muted">
              {labels.rankSeparator}
              {labels.perDay}
            </span>
            {surge ? <span className="block text-accent">{surge}</span> : null}
          </p>
        </div>
        <div className="hidden text-right md:block">
          <p className="font-light text-[26px] leading-tight tracking-[-0.02em] tabular-nums">
            {figure}
          </p>
          <p className="text-muted text-xs">{labels.perDay}</p>
          {surge ? (
            <p className="mt-0.5 text-accent text-sm" data-testid={`rising-surge-${row.video.id}`}>
              {surge}
            </p>
          ) : null}
        </div>
      </div>
    </li>
  );
}

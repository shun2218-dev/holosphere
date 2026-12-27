import Link from 'next/link';
import type { CSSProperties } from 'react';

import { TalentAvatar, type TalentAvatarProps } from '@/components/TalentAvatar/TalentAvatar';
import { Breadcrumb } from '@/components/ui/Breadcrumb/Breadcrumb';
import { Icon } from '@/components/ui/Icon';
import { SummaryText } from '@/components/ui/SummaryText';
import { VideoArt } from '@/components/VideoArt/VideoArt';
import { isSharedChannelOwner } from '@/data/shared-channel';
import { japanYear } from '@/domain/japan-year';
import { buildPairSummary, type PairSummaryLabels } from '@/domain/summary/pair-summary';
import {
  isSmallPair,
  PAIR_PAGE_SIZE,
  PAIR_SHORTS_PREVIEW,
  type TalentPair as Pair,
  type PairHost,
  type PairSessionRow,
  type PairSort,
  type PairSummary,
  type PairVideo,
  pairHostOf,
  peakYear,
} from '@/domain/talent/talent-pair';
import { talentPairHref, talentPath } from '@/domain/talent/talent-url';
import type { Locale } from '@/i18n/config';
import { joinSentences, sentenceGap } from '@/i18n/sentences';
import type { Dictionary } from '@/i18n/types';
import { cn } from '@/utils/cn';
import { formatCount, formatDuration, splitCount } from '@/utils/format';
import { fillTemplate } from '@/utils/template';

export type TalentPairLabels = Dictionary['talent']['pair'];

export interface TalentPairPerson {
  /** `talents.id`. */
  id: string;
  /** In the page's language. */
  name: string;
  /** Their colour (hex): fills the アバター's place when there is no picture. */
  color: string;
  /**
   * Their name's colour, readable everywhere on the page (`pairNameColors` for the two,
   * `talentNameColor` for anyone else). Null is the site's text colour.
   */
  nameColor: string | null;
  /** The same picture as on `/talents`. Leave out when they have none. */
  picture?: TalentAvatarProps['picture'];
}

export interface TalentPairProps {
  /** In the URL's order: the page has the first one's colours. */
  first: TalentPairPerson;
  second: TalentPairPerson;
  /**
   * Everyone else whose channel a video shown is on, by id: their name and colour say
   * whose stream it was (「常闇トワの配信」). Anyone missing is 「ほかの人の配信」.
   */
  people: Readonly<Record<string, TalentPairPerson>>;
  summary: PairSummary;
  /** ISO-8601 of the newest imported video, or null when it isn't known. */
  importedThrough: string | null;
  /** The filter shown. Null is every session. */
  host: PairHost | null;
  sort: PairSort;
  /** How many sessions the filter keeps. */
  filteredCount: number;
  page: number;
  totalPages: number;
  /** This page's sessions, in the order asked for. */
  rows: readonly PairSessionRow[];
  /** Their first session; null when there is none. */
  firstCollab: PairSessionRow | null;
  /** Their most watched session (Shorts apart), as a row; null when no count is known. */
  mostWatched: PairSessionRow | null;
  /** The Shorts shown, newest first: the strip's first few, or all of them. */
  shorts: readonly PairVideo[];
  /** Whether `shorts` is every Short (`?shorts=all`). */
  allShorts: boolean;
  labels: TalentPairLabels;
  /** Names the way back for screen readers. */
  breadcrumbLabel: string;
  /** The sentence under their names (#445). */
  summaryLabels: PairSummaryLabels;
  locale: Locale;
}

/** The list's id: paging lands on it rather than the top of the page. */
const LIST_ID = 'pair-list';
const SHORTS_ID = 'pair-shorts';

/** Japanese time, like the rest of the site's dates for hololive. */
const TIME_ZONE = 'Asia/Tokyo';

const linkFocus =
  'outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-4';

const youtube = (id: string) => `https://www.youtube.com/watch?v=${encodeURIComponent(id)}`;

const colour = (person: { nameColor: string | null } | undefined): CSSProperties | undefined =>
  person?.nameColor ? { color: person.nameColor } : undefined;

interface Formats {
  number: Intl.NumberFormat;
  day: Intl.DateTimeFormat;
  monthDay: Intl.DateTimeFormat;
}

/**
 * Two talents and the collabs they were both in (#400, #430; designs HP-pc, HP-sp,
 * HP-small-sp): their アバター and names in their own colours, how many collabs (回),
 * how many each year, their first collab and the most watched one, and the list: one
 * row per collab (a session, #426), sorted and filtered by URL, with the other
 * channels' videos of it under it. Shorts are apart, as videos (本).
 *
 * A pair with {@link isSmallPair 3 collabs or fewer} gets the plain list: no sort,
 * filter or highlights, and the first day in a sentence (owner, #425).
 *
 * The filters count sessions with a video on that channel, so a collab streamed from
 * both channels is under both, and the filters can add up to more than the total; a
 * note says so (owner, 2026-12-04). No ranking against anyone else: the years are this
 * pair's own. The pictures come from the video ids (`VideoArt`): nothing is read from
 * YouTube.
 */
export function TalentPair(props: TalentPairProps) {
  const { first, second, summary, labels, locale } = props;
  const formats: Formats = {
    number: new Intl.NumberFormat(locale),
    day: new Intl.DateTimeFormat(locale, {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      timeZone: TIME_ZONE,
    }),
    monthDay: new Intl.DateTimeFormat(locale, {
      month: 'long',
      day: 'numeric',
      timeZone: TIME_ZONE,
    }),
  };
  const month = new Intl.DateTimeFormat(locale, {
    year: 'numeric',
    month: 'long',
    timeZone: TIME_ZONE,
  });

  const imported = props.importedThrough
    ? fillTemplate(labels.imported, { date: formats.day.format(new Date(props.importedThrough)) })
    : null;
  const amount = (count: number, one: string, other: string) =>
    count === 1 ? one : fillTemplate(other, { count: formats.number.format(count) });
  const counted = fillTemplate(summary.shorts > 0 ? labels.countNote : labels.countNoteNoShorts, {
    videos: amount(summary.videos, labels.videosOne, labels.videos),
    shorts: amount(summary.shorts, labels.shortsOne, labels.shorts),
  });
  // Said only when it happened: some collab here had more than one channel's video.
  const merged = summary.videos - summary.shorts > summary.total ? labels.mergedNote : null;
  // Under their names (#445): when, how many, and their busiest year.
  const intro = buildPairSummary(
    { first: first.name, second: second.name },
    summary,
    props.summaryLabels,
    {
      number: (value) => formats.number.format(value),
      month: (iso) => month.format(new Date(iso)),
    },
    locale,
  );
  const note = [counted, merged, imported].filter((line) => line !== null);
  const small = isSmallPair(summary);

  return (
    <div data-testid="talent-pair" className="flex flex-col">
      <Breadcrumb
        href={talentPath(locale, first.id)}
        label={first.name}
        navLabel={props.breadcrumbLabel}
        testId="pair-back"
      />

      <header className="mt-2 flex flex-col gap-5 lg:mt-6 lg:grid lg:grid-cols-[328px_minmax(0,1fr)] lg:items-end lg:gap-12">
        <div className="grid grid-cols-2 gap-1.5 lg:gap-2">
          <TalentAvatar picture={first.picture} color={first.color} size="tile" />
          <TalentAvatar picture={second.picture} color={second.color} size="tile" />
        </div>
        <div className="min-w-0">
          <h1 className="break-keep font-light text-[36px] leading-[1.25] tracking-[-0.04em] [overflow-wrap:anywhere] lg:text-[64px] lg:leading-[1.15]">
            <PersonName person={first} locale={locale} />
            {/* Real spaces, so the heading reads "A and B" as text (copied, read out,
                indexed); the margins make up the rest of the gap. */}
            <span className="mx-1 text-[22px] text-muted lg:mx-2 lg:text-4xl">
              {` ${labels.and} `}
            </span>
            <br className="lg:hidden" />
            <PersonName person={second} locale={locale} />
          </h1>
          {intro.length > 0 ? (
            <p
              className="mt-3.5 max-w-[34em] text-[15px] leading-[1.8] lg:mt-[18px] lg:text-base"
              data-testid="pair-summary"
            >
              <SummaryText summary={intro} />
            </p>
          ) : null}
          {summary.videos > 0 ? (
            <p
              className="mt-3.5 flex items-baseline text-[15px] lg:mt-[18px] lg:text-lg"
              data-testid="pair-count"
            >
              {labels.countLabel}
              <span className="mr-0.5 ml-4 font-light text-[44px] tabular-nums leading-none tracking-[-0.03em] lg:ml-5 lg:text-[56px]">
                {formats.number.format(summary.total)}
              </span>
              {labels.countUnit}
            </p>
          ) : null}
          {summary.videos > 0 ? (
            <p
              className="mt-2 text-muted text-xs leading-[1.8] lg:text-[13px]"
              data-testid="pair-count-note"
            >
              {joinSentences(locale, ...note)}
            </p>
          ) : null}
        </div>
      </header>

      {summary.videos === 0 ? (
        <PairEmpty
          first={first}
          second={second}
          imported={imported}
          labels={labels}
          locale={locale}
        />
      ) : (
        <>
          {small && props.firstCollab ? (
            <p className="mt-7 text-[15px] lg:mt-10 lg:text-lg" data-testid="pair-first-day">
              {labels.firstDay}{' '}
              <span className="font-light text-2xl tracking-[-0.02em] lg:text-[28px]">
                {formats.day.format(new Date(props.firstCollab.startedAt))}
              </span>
            </p>
          ) : null}
          {/* Years and highlights; a small pair has neither highlight, one year no bars. */}
          {summary.years.length > 1 || !small ? (
            <PairOverview {...props} small={small} formats={formats} />
          ) : null}
          {summary.total > 0 ? <PairList {...props} small={small} formats={formats} /> : null}
          {props.shorts.length > 0 ? <PairShorts {...props} formats={formats} /> : null}
        </>
      )}
    </div>
  );
}

function PersonName({ person, locale }: { person: TalentPairPerson; locale: Locale }) {
  return (
    <Link
      href={talentPath(locale, person.id)}
      className={cn(linkFocus, 'decoration-1 underline-offset-8 hover:underline')}
      style={colour(person)}
      data-testid={`pair-name-${person.id}`}
    >
      {person.name}
    </Link>
  );
}

/** The person whose channel `hostId` is, if the page knows them. */
function personOf(props: TalentPairProps, hostId: string): TalentPairPerson | undefined {
  const host = pairHostOf(hostId, { first: props.first.id, second: props.second.id });
  return host === 'others' ? props.people[hostId] : props[host];
}

/** The two share one channel, so none of it is one person's (#532). */
const shareChannel = ({ first, second }: Pick<TalentPairProps, 'first' | 'second'>) =>
  isSharedChannelOwner(first.id) && isSharedChannelOwner(second.id);

/** 「星街すいせいの配信」 in their colour, or 「ほかの人の配信」 muted. */
function HostName({
  props,
  hostId,
  template,
  testId,
}: {
  props: TalentPairProps;
  hostId: string;
  /** `hostOf` or `channelOf`. */
  template: string;
  testId?: string;
}) {
  if (shareChannel(props) && isSharedChannelOwner(hostId)) {
    return (
      <span className="text-ink" data-testid={testId}>
        {props.labels.sharedChannel}
      </span>
    );
  }
  const person = personOf(props, hostId);
  if (!person) {
    return (
      <span className="text-muted" data-testid={testId}>
        {props.labels.hostOthers}
      </span>
    );
  }
  return (
    <span
      className={person.nameColor ? undefined : 'text-ink'}
      style={colour(person)}
      data-testid={testId}
    >
      {fillTemplate(template, { name: person.name })}
    </span>
  );
}

/** "None" is only as far as the import goes, so it says how far that is. */
function PairEmpty({
  first,
  second,
  imported,
  labels,
  locale,
}: Pick<TalentPairProps, 'first' | 'second' | 'labels' | 'locale'> & { imported: string | null }) {
  return (
    <section
      aria-labelledby="pair-empty-heading"
      data-testid="pair-empty"
      className="mt-10 border-white/14 border-t pt-6 lg:mt-14"
    >
      <h2
        id="pair-empty-heading"
        className="font-light text-[22px] leading-[1.4] tracking-[-0.02em] lg:text-2xl"
      >
        {labels.emptyHeading}
      </h2>
      {imported ? (
        <p
          className="mt-2 text-muted text-xs leading-[1.8] lg:text-[13px]"
          data-testid="pair-empty-imported"
        >
          {imported}
        </p>
      ) : null}
      <ul className="mt-3 flex flex-col">
        {[first, second].map((person) => (
          <li key={person.id}>
            <Link
              href={talentPath(locale, person.id)}
              data-testid={`pair-empty-link-${person.id}`}
              className={cn(
                linkFocus,
                'inline-flex min-h-11 items-center text-[15px] underline decoration-white/40 underline-offset-4 hover:text-accent',
              )}
            >
              {fillTemplate(labels.emptyLink, { name: person.name })}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The years' bars beside the two highlights on a PC, above them on a phone. */
function PairOverview(props: TalentPairProps & { small: boolean; formats: Formats }) {
  const { summary, small } = props;
  const bars = summary.years.length > 1;
  const highlights = !small && (props.firstCollab !== null || props.mostWatched !== null);
  if (!bars && !highlights) return null;
  return (
    <div
      className={cn(
        'mt-11 flex flex-col gap-7 lg:mt-[72px]',
        bars && highlights && 'lg:grid lg:grid-cols-[minmax(0,600px)_minmax(0,1fr)] lg:gap-[72px]',
      )}
    >
      {bars ? <PairYears {...props} /> : null}
      {highlights ? <PairHighlights {...props} /> : null}
    </div>
  );
}

function PairYears({
  summary,
  importedThrough,
  labels,
  locale,
  formats,
}: TalentPairProps & { formats: Formats }) {
  const { years } = summary;
  const { number } = formats;
  const most = Math.max(1, ...years.map((y) => y.count));
  const peak = peakYear(years) ?? { year: 0, count: 0 };
  const last = years.length - 1;
  // The import's own year is still going: say up to when.
  const partial =
    importedThrough !== null && japanYear(Date.parse(importedThrough)) === years[last]?.year
      ? fillTemplate(labels.yearsPartial, {
          year: years[last].year,
          date: formats.monthDay.format(new Date(importedThrough)),
        })
      : null;
  return (
    <section aria-labelledby="pair-years-heading" data-testid="pair-years" className="min-w-0">
      <h2 id="pair-years-heading" className="font-light text-2xl tracking-[-0.02em] lg:text-[28px]">
        {labels.yearsHeading}
      </h2>
      <p className="mt-0.5 text-muted text-xs lg:mt-1 lg:text-[13px]" data-testid="pair-years-peak">
        {fillTemplate(labels.yearsPeak, { year: peak.year, count: number.format(peak.count) })}
      </p>
      {/* The bars are a picture of the list below, which says the same in words. */}
      <ul className="sr-only">
        {years.map((y) => (
          <li key={y.year}>
            {fillTemplate(labels.yearCount, { year: y.year, count: number.format(y.count) })}
          </li>
        ))}
      </ul>
      <div aria-hidden="true">
        <div className="mt-3.5 flex h-[140px] items-end gap-1.5 lg:mt-[18px] lg:h-[170px] lg:gap-3">
          {years.map((y, index) => {
            const strong = index === last || y.count === peak.count;
            return (
              <div
                key={y.year}
                className="flex h-full min-w-0 flex-1 flex-col items-center justify-end"
              >
                <span
                  className={cn(
                    'font-light tabular-nums leading-normal',
                    strong ? 'text-base text-ink lg:text-xl' : 'text-muted text-xs lg:text-[15px]',
                  )}
                  data-testid={`pair-year-count-${y.year}`}
                >
                  {number.format(y.count)}
                </span>
                <span
                  data-testid={`pair-year-${y.year}`}
                  className={cn(
                    'w-full rounded-sm',
                    // One colour each: `cn` doesn't settle two conflicting classes.
                    y.count === 0
                      ? 'h-px bg-white/14'
                      : index === last
                        ? 'h-[max(3px,calc(var(--r)*104px))] bg-accent lg:h-[max(3px,calc(var(--r)*128px))]'
                        : y.count === peak.count
                          ? 'h-[max(3px,calc(var(--r)*104px))] bg-white/60 lg:h-[max(3px,calc(var(--r)*128px))]'
                          : 'h-[max(3px,calc(var(--r)*104px))] bg-white/[0.34] lg:h-[max(3px,calc(var(--r)*128px))]',
                  )}
                  style={{ '--r': y.count / most } as CSSProperties}
                />
              </div>
            );
          })}
        </div>
        <div className="mt-1.5 flex gap-1.5 text-[10px] text-muted tabular-nums lg:mt-2 lg:gap-3 lg:text-xs">
          {years.map((y) => (
            <span key={y.year} className="min-w-0 flex-1 text-center">
              <span className="lg:hidden">
                {fillTemplate(labels.yearShort, { yy: String(y.year).slice(2) })}
              </span>
              <span className="hidden lg:inline">{y.year}</span>
            </span>
          ))}
        </div>
      </div>
      <p className="mt-2 text-[11px] text-muted/75 lg:mt-2.5 lg:text-xs">
        {joinSentences(locale, partial, summary.shorts > 0 ? labels.yearsNoShorts : null)}
      </p>
    </section>
  );
}

/** Their first collab and the most watched video: a picture, what it is, one number. */
function PairHighlights(props: TalentPairProps & { formats: Formats }) {
  const { firstCollab, mostWatched, labels, locale, formats } = props;
  return (
    <ul aria-label={labels.highlightsAria} data-testid="pair-highlights" className="min-w-0">
      {firstCollab ? (
        <Highlight
          testId="pair-first-collab"
          video={firstCollab.video}
          kicker={labels.firstCollab}
          detail={
            <>
              <HostName props={props} hostId={firstCollab.video.hostId} template={labels.hostOf} />
              {firstCollab.others.length > 0
                ? labels.separator +
                  (firstCollab.others.length === 1
                    ? labels.otherViewsOne
                    : fillTemplate(labels.otherViews, {
                        count: formats.number.format(firstCollab.others.length),
                      }))
                : null}
            </>
          }
          big={formats.day.format(new Date(firstCollab.startedAt))}
          labels={labels}
        />
      ) : null}
      {mostWatched?.video.views != null ? (
        <Highlight
          testId="pair-most-watched"
          video={mostWatched.video}
          kicker={labels.mostWatched}
          detail={
            <>
              <HostName
                props={props}
                hostId={mostWatched.video.hostId}
                template={labels.channelOf}
              />
              {labels.separator}
              {/* The session's date, as its row in the list has it. */}
              {formats.day.format(new Date(mostWatched.startedAt))}
            </>
          }
          big={<Views count={mostWatched.video.views} labels={labels} locale={locale} />}
          labels={labels}
        />
      ) : null}
    </ul>
  );
}

function Views({
  count,
  labels,
  locale,
}: {
  count: number;
  labels: TalentPairLabels;
  locale: Locale;
}) {
  const { number, suffix } = splitCount(count, locale);
  return (
    <>
      {number}
      <span className="text-xs tracking-normal lg:text-[13px]">
        {suffix}
        {labels.viewsUnit}
      </span>
    </>
  );
}

function Highlight({
  testId,
  video,
  kicker,
  detail,
  big,
  labels,
}: {
  testId: string;
  video: PairVideo;
  kicker: string;
  detail: React.ReactNode;
  big: React.ReactNode;
  labels: TalentPairLabels;
}) {
  return (
    <li
      data-testid={testId}
      className="relative grid grid-cols-[136px_minmax(0,1fr)] gap-3 border-white/16 border-t py-3.5 lg:grid-cols-[208px_minmax(0,1fr)] lg:gap-5 lg:py-4"
    >
      <VideoArt videoId={video.id} shape="wide" size="sm" />
      <span className="flex min-w-0 flex-col gap-px lg:gap-0.5">
        <span className="text-accent text-xs lg:text-[13px]">{kicker}</span>
        <a
          href={youtube(video.id)}
          target="_blank"
          rel="noopener noreferrer"
          className={cn(
            linkFocus,
            'line-clamp-2 font-medium text-sm leading-[1.45] [overflow-wrap:anywhere] after:absolute after:inset-0 hover:underline lg:text-base lg:leading-normal',
          )}
        >
          {video.title}
          <span className="sr-only">{labels.newTab}</span>
        </a>
        {/* The number before the detail on a phone, after it on a PC (HP-sp, HP-pc). */}
        <span className="order-last text-[11px] text-muted lg:order-none lg:text-[13px]">
          {detail}
        </span>
        <span className="font-light text-lg tracking-[-0.02em] lg:text-[22px] lg:leading-[1.4]">
          {big}
        </span>
      </span>
    </li>
  );
}

function PairList(props: TalentPairProps & { small: boolean; formats: Formats }) {
  const {
    first,
    second,
    host,
    sort,
    filteredCount,
    page,
    totalPages,
    rows,
    labels,
    locale,
    small,
    formats,
    allShorts,
  } = props;
  const { number, day } = formats;
  const pair: Pair = { first: first.id, second: second.id };
  const shownFrom = (page - 1) * PAIR_PAGE_SIZE + 1;
  const shownTo = shownFrom + rows.length - 1;
  const remaining = Math.max(0, filteredCount - shownTo);
  const at = (target: number) =>
    `${talentPairHref(locale, pair, { host, sort, page: target, allShorts })}#${LIST_ID}`;

  return (
    <section
      id={LIST_ID}
      aria-labelledby="pair-list-heading"
      className="mt-[52px] scroll-mt-4 lg:mt-[88px]"
    >
      <h2
        id="pair-list-heading"
        className="font-light text-[30px] leading-[1.3] tracking-[-0.02em] lg:text-[44px] lg:tracking-[-0.03em]"
      >
        {labels.listHeading}
      </h2>

      {small ? null : <PairControls {...props} pair={pair} />}

      {page > 1 ? (
        <nav
          aria-label={labels.pagesAria}
          className="mt-3 flex flex-wrap items-center gap-x-4 text-muted text-sm"
        >
          <span data-testid="pair-range">
            {fillTemplate(labels.range, {
              from: number.format(shownFrom),
              to: number.format(shownTo),
              total: number.format(filteredCount),
            })}
          </span>
          <Link
            href={at(page - 1)}
            data-testid="pair-previous"
            className={cn(
              linkFocus,
              'inline-flex min-h-11 items-center text-ink underline decoration-white/40 underline-offset-4 hover:text-accent',
            )}
          >
            {fillTemplate(labels.previous, { count: number.format(PAIR_PAGE_SIZE) })}
          </Link>
        </nav>
      ) : null}

      {small ? null : (
        <div
          aria-hidden="true"
          className="mt-[18px] hidden grid-cols-[208px_minmax(0,1fr)_110px_96px] gap-6 pb-1.5 text-muted/75 text-xs lg:grid"
        >
          <span className="col-start-3 text-right">{labels.columnViews}</span>
          <span className="text-right">{labels.columnLength}</span>
        </div>
      )}

      <ol className={cn(small ? 'mt-3.5' : 'mt-2.5 lg:mt-0')} data-testid="pair-rows">
        {rows.map((row) => (
          <PairListRow key={row.video.id} row={row} props={props} day={day} small={small} />
        ))}
      </ol>

      {page < totalPages ? (
        <nav
          aria-label={labels.pagesAria}
          className="mt-2 lg:mt-3 lg:flex lg:items-center lg:gap-5"
        >
          <Link
            href={at(page + 1)}
            data-testid="pair-more"
            className={cn(
              linkFocus,
              'flex min-h-12 items-center justify-center gap-2 px-8 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.5)] hover:bg-white/10 lg:inline-flex',
            )}
          >
            {labels.more}
            <span className="text-muted/75 text-xs lg:hidden">
              {fillTemplate(labels.moreLeft, { count: number.format(remaining) })}
            </span>
          </Link>
          <span className="hidden text-[13px] text-muted/75 lg:inline">
            {fillTemplate(labels.moreLeft, { count: number.format(remaining) })}
          </span>
        </nav>
      ) : rows.length > 0 ? (
        <p className="mt-2.5 text-muted/75 text-xs lg:text-[13px]" data-testid="pair-all-shown">
          {labels.allShown}
        </p>
      ) : null}
    </section>
  );
}

/** Sort tabs and filter chips. Each keeps the other, and goes back to page 1. */
function PairControls(props: TalentPairProps & { pair: Pair }) {
  // Every control keeps `?shorts=all`, so an opened Shorts strip stays open (#448).
  const { first, second, summary, host, sort, allShorts, labels, locale, pair } = props;
  const number = new Intl.NumberFormat(locale);
  const sorts: { sort: PairSort; label: string }[] = [
    { sort: 'newest', label: labels.sortNewest },
    { sort: 'oldest', label: labels.sortOldest },
    { sort: 'views', label: labels.sortViews },
  ];
  const chips: {
    host: PairHost | null;
    label: string;
    count: number;
    person?: TalentPairPerson;
  }[] = [
    { host: null, label: labels.filterAll, count: summary.total },
    {
      host: 'first',
      label: fillTemplate(labels.filterHost, { name: first.name }),
      count: summary.byHost.first,
      person: first,
    },
    {
      host: 'second',
      label: fillTemplate(labels.filterHost, { name: second.name }),
      count: summary.byHost.second,
      person: second,
    },
    { host: 'others', label: labels.filterOthers, count: summary.byHost.others },
  ];
  const shown = chips
    .filter((chip) => chip.host === null || chip.count > 0)
    .map((chip) =>
      chip.person && shareChannel(props)
        ? { ...chip, label: labels.sharedChannel, person: undefined }
        : chip,
    );
  // A collab streamed on two channels is under both, so the chips can add up past 「すべて」.
  const overlaps =
    summary.byHost.first + summary.byHost.second + summary.byHost.others > summary.total;

  return (
    <>
      <nav
        aria-label={labels.sortAria}
        data-testid="pair-sort"
        className="mt-2.5 flex gap-[22px] border-white/18 border-b text-sm lg:mt-[18px] lg:gap-7 lg:text-[15px]"
      >
        {sorts.map((item) => {
          const current = item.sort === sort;
          return (
            <Link
              key={item.sort}
              href={talentPairHref(locale, pair, { host, sort: item.sort, allShorts })}
              aria-current={current ? 'true' : undefined}
              data-testid={`pair-sort-${item.sort}`}
              className={cn(
                linkFocus,
                'inline-flex min-h-11 items-center',
                current
                  ? 'text-ink shadow-[inset_0_-2px_0_var(--color-accent)]'
                  : 'text-muted/75 hover:text-ink',
              )}
            >
              {item.label}
            </Link>
          );
        })}
      </nav>

      <div
        role="group"
        aria-label={labels.filterAria}
        data-testid="pair-filter"
        // A phone scrolls the chips sideways, out to the screen's edge.
        className="-mr-5 mt-3 flex gap-1.5 overflow-x-auto pr-5 md:-mr-10 md:pr-10 lg:mr-0 lg:mt-4 lg:flex-wrap lg:gap-2 lg:overflow-visible lg:pr-0"
      >
        {shown.map((chip) => {
          const current = chip.host === host;
          return (
            <Link
              key={chip.host ?? 'all'}
              href={talentPairHref(locale, pair, { host: chip.host, sort, allShorts })}
              aria-current={current ? 'true' : undefined}
              data-testid={`pair-filter-${chip.host ?? 'all'}`}
              className={cn(
                linkFocus,
                'inline-flex min-h-11 flex-none items-center gap-1.5 whitespace-nowrap px-3 text-[13px] leading-snug transition-colors motion-reduce:transition-none lg:gap-2 lg:px-4 lg:text-sm',
                current ? 'bg-accent text-on-accent' : 'bg-white/8 hover:bg-white/16',
              )}
            >
              {current ? <Icon name="check" /> : null}
              <span style={current ? undefined : colour(chip.person)}>{chip.label}</span>
              <span className="text-[11px] tabular-nums opacity-75 lg:text-xs">
                {fillTemplate(labels.filterCount, { count: number.format(chip.count) })}
              </span>
            </Link>
          );
        })}
      </div>
      {overlaps || shown.length > 2 ? (
        <p
          className={cn(
            'mt-1.5 text-[11px] text-muted/75 lg:mt-2 lg:text-xs',
            // Without the overlap, only the phone's 「横にスクロール」 is in it.
            !overlaps && 'lg:hidden',
          )}
          data-testid="pair-filter-note"
        >
          {shown.length > 2 ? (
            <span className="lg:hidden">
              {labels.filterScroll}
              {overlaps ? sentenceGap(locale) : null}
            </span>
          ) : null}
          {overlaps ? labels.filterOverlap : null}
        </p>
      ) : null}
    </>
  );
}

function PairListRow({
  row,
  props,
  day,
  small,
}: {
  row: PairSessionRow;
  props: TalentPairProps;
  day: Intl.DateTimeFormat;
  small: boolean;
}) {
  const { labels, locale } = props;
  const { video } = row;
  const length = video.durationMin > 0 ? formatDuration(video.durationMin, locale) : null;
  const views =
    video.views !== null
      ? fillTemplate(labels.views, { count: formatCount(video.views, locale) })
      : null;
  const pair: Pair = { first: props.first.id, second: props.second.id };
  // With other views, a PC row has two lines beside the picture: the video, then them.
  const povs = row.others.length > 0;
  return (
    <li
      data-testid={`pair-row-${video.id}`}
      data-host={pairHostOf(video.hostId, pair)}
      className="relative grid grid-cols-[136px_minmax(0,1fr)] gap-x-3 border-white/16 border-t py-3.5 lg:grid-cols-[208px_minmax(0,1fr)_110px_96px] lg:items-center lg:gap-x-6 lg:py-4"
    >
      <span className={povs ? 'lg:row-span-2' : undefined}>
        <VideoArt videoId={video.id} shape="wide" size="sm" />
      </span>
      <span className={cn('flex min-w-0 flex-col gap-px lg:gap-[3px]', povs && 'lg:self-end')}>
        <span className="text-[11px] lg:text-[13px]">
          {/* The session's start, which the order and the year bars use too. */}
          <time dateTime={row.startedAt} className="text-muted">
            {day.format(new Date(row.startedAt))}
            {labels.separator}
          </time>
          <HostName
            props={props}
            hostId={video.hostId}
            template={labels.hostOf}
            testId={`pair-row-host-${video.id}`}
          />
        </span>
        <a
          href={youtube(video.id)}
          target="_blank"
          rel="noopener noreferrer"
          className={cn(
            linkFocus,
            // The whole row is the link's to tap; the title names it.
            'line-clamp-3 font-medium text-sm leading-[1.45] [overflow-wrap:anywhere] after:absolute after:inset-0 hover:underline lg:line-clamp-2 lg:text-base lg:leading-normal',
          )}
        >
          {video.title}
          <span className="sr-only">{labels.newTab}</span>
        </a>
        {length || (views && !small) ? (
          <span className="text-[11px] text-muted lg:hidden">
            {[length, small ? null : views].filter(Boolean).join(labels.separator)}
          </span>
        ) : null}
      </span>
      {povs ? (
        <span
          className="col-span-2 mt-1.5 flex flex-wrap items-center gap-x-3.5 text-xs lg:col-span-1 lg:col-start-2 lg:mt-1 lg:self-start lg:gap-x-4 lg:text-[13px]"
          data-testid={`pair-row-povs-${video.id}`}
        >
          <span className="text-[11px] text-muted/75 lg:text-xs">{labels.povLabel}</span>
          {row.others.map((other) => (
            <PovLink key={other.id} video={other} props={props} />
          ))}
        </span>
      ) : null}
      {/* PC's columns. The header row is hidden from screen readers, so each cell
          names its number, and a missing one says so. */}
      <span
        className={cn(
          'hidden self-center text-right font-light text-lg text-muted tabular-nums lg:col-start-3 lg:row-start-1 lg:block',
          povs && 'lg:row-span-2',
        )}
        data-testid={`pair-row-views-${video.id}`}
      >
        {video.views !== null ? (
          <>
            <span className="sr-only">{labels.columnViews} </span>
            {formatCount(video.views, locale)}
          </>
        ) : (
          <Unknown label={labels.viewsUnknown} />
        )}
      </span>
      <span
        className={cn(
          'hidden self-center text-right text-[13px] text-muted tabular-nums lg:col-start-4 lg:row-start-1 lg:block',
          povs && 'lg:row-span-2',
        )}
        data-testid={`pair-row-length-${video.id}`}
      >
        {length ? (
          <>
            <span className="sr-only">{labels.columnLength} </span>
            {length}
          </>
        ) : (
          <Unknown label={labels.lengthUnknown} />
        )}
      </span>
    </li>
  );
}

/** A number that isn't known: a dash to see, words to hear. */
function Unknown({ label }: { label: string }) {
  return (
    <>
      <span aria-hidden="true">—</span>
      <span className="sr-only">{label}</span>
    </>
  );
}

/** Another channel's video of the same collab: their アバター, name and its length. */
function PovLink({ video, props }: { video: PairVideo; props: TalentPairProps }) {
  const { labels, locale } = props;
  const person = personOf(props, video.hostId);
  const name = person?.name ?? labels.hostOthers;
  const length = video.durationMin > 0 ? formatDuration(video.durationMin, locale) : null;
  return (
    <a
      href={youtube(video.id)}
      target="_blank"
      rel="noopener noreferrer"
      data-testid={`pair-pov-${video.id}`}
      aria-label={`${fillTemplate(labels.povLink, { name })}${length ? labels.separator + length : ''}${labels.newTab}`}
      className={cn(
        linkFocus,
        // Above the row's own link, and at least 36px to tap (HP-sp).
        'relative z-10 inline-flex min-h-9 items-center gap-1.5 underline decoration-white/30 underline-offset-4 hover:decoration-white',
      )}
    >
      {person ? (
        <span className="block size-5 lg:size-[22px]">
          <TalentAvatar picture={person.picture} color={person.color} size="fill" />
        </span>
      ) : null}
      <span className={person?.nameColor ? undefined : 'text-ink'} style={colour(person)}>
        {name}
      </span>
      <span className="inline-flex items-center gap-0.5 text-muted">
        {length}
        <Icon name="arrow-up-right" />
      </span>
    </a>
  );
}

/** The Shorts, apart from the count: a strip, and every one on `?shorts=all`. */
function PairShorts(props: TalentPairProps & { formats: Formats }) {
  const { first, second, summary, host, sort, page, shorts, allShorts, labels, locale, formats } =
    props;
  const pair: Pair = { first: first.id, second: second.id };
  const count = fillTemplate(labels.shortsCount, { count: formats.number.format(summary.shorts) });
  const more = summary.shorts > PAIR_SHORTS_PREVIEW;
  const toggle = `${talentPairHref(locale, pair, { host, sort, page, allShorts: !allShorts })}#${SHORTS_ID}`;
  const toggleClass = cn(
    linkFocus,
    'inline-flex min-h-11 items-center text-[13px] underline underline-offset-4 hover:text-accent',
  );
  return (
    <section
      id={SHORTS_ID}
      aria-labelledby="pair-shorts-heading"
      data-testid="pair-shorts"
      className="mt-[52px] scroll-mt-4 border-white/16 border-t pt-[18px] lg:mt-[72px] lg:grid lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-8 lg:pt-6"
    >
      <div>
        <div className="flex items-baseline justify-between lg:block">
          <h2 id="pair-shorts-heading" className="font-light text-xl">
            {labels.shortsHeading}
            <span className="ml-1.5 text-[13px] text-muted lg:hidden">{count}</span>
          </h2>
          {more ? (
            <Link
              href={toggle}
              className={cn(toggleClass, 'lg:hidden')}
              data-testid="pair-shorts-toggle-phone"
            >
              {allShorts ? labels.shortsFewer : labels.shortsAllPhone}
            </Link>
          ) : null}
        </div>
        <p className="text-muted text-xs lg:mt-1 lg:text-[13px]">
          <span className="hidden lg:inline">
            {fillTemplate(labels.shortsCountNote, { count })}
            {sentenceGap(locale)}
          </span>
          {labels.shortsNote}
        </p>
        {more ? (
          <p className="mt-1 hidden lg:block">
            <Link href={toggle} className={toggleClass} data-testid="pair-shorts-toggle">
              {allShorts
                ? labels.shortsFewer
                : fillTemplate(labels.shortsAll, { count: formats.number.format(summary.shorts) })}
            </Link>
          </p>
        ) : null}
      </div>
      <ul
        className={cn(
          'mt-3 flex gap-2.5 lg:mt-0 lg:gap-3.5',
          allShorts ? 'flex-wrap' : '-mr-5 overflow-x-auto pr-5 md:-mr-10 md:pr-10 lg:mr-0 lg:pr-0',
        )}
        data-testid="pair-shorts-list"
      >
        {shorts.map((video) => (
          // `relative`: its hidden 「新しいタブ」 stays inside the strip that scrolls.
          <li key={video.id} className="relative w-[104px] flex-none lg:w-32">
            <a
              href={`https://www.youtube.com/shorts/${encodeURIComponent(video.id)}`}
              target="_blank"
              rel="noopener noreferrer"
              className={cn(linkFocus, 'group flex flex-col gap-1 lg:gap-1.5')}
            >
              <VideoArt videoId={video.id} shape="tall" size="sm" />
              <span className="line-clamp-2 text-[11px] leading-[1.45] [overflow-wrap:anywhere] group-hover:underline lg:text-xs">
                {video.title}
                <span className="sr-only">{labels.newTab}</span>
              </span>
              <time
                dateTime={video.startedAt}
                className="hidden text-[11px] text-muted/75 lg:block"
              >
                {formats.monthDay.format(new Date(video.startedAt))}
              </time>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

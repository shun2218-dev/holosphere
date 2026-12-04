import Link from 'next/link';

import { TalentAvatar, type TalentAvatarProps } from '@/components/TalentAvatar/TalentAvatar';
import { Breadcrumb } from '@/components/ui/Breadcrumb/Breadcrumb';
import { VideoArt } from '@/components/VideoArt/VideoArt';
import {
  PAIR_PAGE_SIZE,
  type TalentPair as Pair,
  type PairHost,
  type PairSummary,
} from '@/domain/talent/talent-pair';
import { talentPairHref, talentPath } from '@/domain/talent/talent-url';
import type { Locale } from '@/i18n/config';
import { joinSentences } from '@/i18n/sentences';
import type { Dictionary } from '@/i18n/types';
import { cn } from '@/utils/cn';
import { formatDuration } from '@/utils/format';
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
   * Their name's colour, readable everywhere on the page (`pairNameColors`). Null is
   * the site's text colour.
   */
  nameColor: string | null;
  /** The same picture as on `/talents`. Leave out when they have none. */
  picture?: TalentAvatarProps['picture'];
}

export interface TalentPairRow {
  /** YouTube video id — the picture comes from it. */
  id: string;
  title: string;
  /** ISO-8601. */
  startedAt: string;
  /** 0 or less when the length isn't known: it is left out. */
  durationMin: number;
  host: PairHost;
}

export interface TalentPairProps {
  /** In the URL's order: the page has the first one's colours. */
  first: TalentPairPerson;
  second: TalentPairPerson;
  summary: PairSummary;
  /** ISO-8601 of the newest imported video, or null when it isn't known. */
  importedThrough: string | null;
  /** The filter shown. Null is every video. */
  host: PairHost | null;
  /** How many videos the filter keeps. */
  filteredCount: number;
  page: number;
  totalPages: number;
  /** Newest first: this page's. */
  rows: readonly TalentPairRow[];
  labels: TalentPairLabels;
  locale: Locale;
}

/** The list's id: paging lands on it rather than the top of the page. */
const LIST_ID = 'pair-list';

/** Japanese time, like the rest of the site's dates for hololive. */
const TIME_ZONE = 'Asia/Tokyo';

const linkFocus =
  'outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-4';

/**
 * Two talents and the streams they were both in (#400, design P-pc / P-sp): their
 * アバター and names in their own colours, how many collabs (回), how many each year,
 * and the list of videos (本), newest first, filtered by whose channel it was on and
 * paged by URL.
 *
 * The count is the talent page's collaborator count: sessions, one per event however
 * many channels streamed it, Shorts apart (#426, `talent-pair.ts`). A note under it
 * says so, with how many videos and Shorts are behind it. The list still has a row
 * per video. No ranking:
 * the years are this pair's own, and nothing compares them with anyone else.
 * The pictures come from the video ids (`VideoArt`), so nothing is read from YouTube.
 */
export function TalentPair(props: TalentPairProps) {
  const { first, second, summary, labels, locale } = props;
  const pair: Pair = { first: first.id, second: second.id };
  const number = new Intl.NumberFormat(locale);
  const month = new Intl.DateTimeFormat(locale, {
    year: 'numeric',
    month: 'long',
    timeZone: TIME_ZONE,
  });
  const day = new Intl.DateTimeFormat(locale, {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: TIME_ZONE,
  });

  const period =
    summary.firstAt && summary.lastAt
      ? month.format(new Date(summary.firstAt)) === month.format(new Date(summary.lastAt))
        ? fillTemplate(labels.periodOne, { month: month.format(new Date(summary.firstAt)) })
        : fillTemplate(labels.period, {
            from: month.format(new Date(summary.firstAt)),
            to: month.format(new Date(summary.lastAt)),
          })
      : null;
  const imported = props.importedThrough
    ? fillTemplate(labels.imported, { date: day.format(new Date(props.importedThrough)) })
    : null;
  const amount = (count: number, one: string, other: string) =>
    count === 1 ? one : fillTemplate(other, { count: number.format(count) });
  const counted = fillTemplate(summary.shorts > 0 ? labels.countNote : labels.countNoteNoShorts, {
    videos: amount(summary.videos, labels.videosOne, labels.videos),
    shorts: amount(summary.shorts, labels.shortsOne, labels.shorts),
  });
  const note = [counted, period, imported].filter((line) => line !== null);

  return (
    <div data-testid="talent-pair" className="flex flex-col">
      <Breadcrumb href={talentPath(locale, first.id)} label={first.name} testId="pair-back" />

      <header className="mt-2 flex flex-col gap-5 lg:mt-6 lg:grid lg:grid-cols-[300px_minmax(0,1fr)] lg:items-end lg:gap-12">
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
          {summary.videos > 0 ? (
            <p className="mt-3 text-base lg:mt-4 lg:text-lg" data-testid="pair-count">
              {labels.countLabel}
              <span className="ml-4 font-light text-[32px] tabular-nums tracking-[-0.03em] lg:text-[40px]">
                {number.format(summary.total)}
              </span>
              {labels.countUnit}
            </p>
          ) : null}
          {summary.videos > 0 ? (
            <p
              className="mt-1 text-muted text-xs leading-[1.8] lg:text-[13px]"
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
          {/* Only Shorts together: no session, so no year to draw. */}
          {summary.years.length > 0 ? (
            <PairYears summary={summary} labels={labels} locale={locale} />
          ) : null}
          <PairList {...props} pair={pair} day={day} />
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
      style={person.nameColor ? { color: person.nameColor } : undefined}
      data-testid={`pair-name-${person.id}`}
    >
      {person.name}
    </Link>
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

function PairYears({
  summary,
  labels,
  locale,
}: Pick<TalentPairProps, 'summary' | 'labels' | 'locale'>) {
  const { years } = summary;
  const most = Math.max(1, ...years.map((y) => y.count));
  const number = new Intl.NumberFormat(locale);
  const last = years.length - 1;
  return (
    <section
      aria-labelledby="pair-years-heading"
      data-testid="pair-years"
      className="mt-10 lg:mt-14"
    >
      <h2 id="pair-years-heading" className="mb-2.5 font-light text-[22px] lg:mb-3 lg:text-2xl">
        {labels.yearsHeading}
      </h2>
      {/* The bars are a picture of the list below, which says the same in words. */}
      <ul className="sr-only">
        {years.map((y) => (
          <li key={y.year}>
            {fillTemplate(labels.yearCount, { year: y.year, count: number.format(y.count) })}
          </li>
        ))}
      </ul>
      <div aria-hidden="true" className="lg:max-w-[640px]">
        <div className="flex h-14 items-end gap-1.5 lg:h-[72px] lg:gap-2.5">
          {years.map((y, index) => (
            <span
              key={y.year}
              data-testid={`pair-year-${y.year}`}
              className={cn(
                'min-w-0 flex-1 rounded-sm',
                // One colour each: `cn` doesn't settle two conflicting classes.
                y.count === 0 ? 'bg-white/14' : index === last ? 'bg-accent' : 'bg-white/42',
              )}
              style={{ height: y.count === 0 ? '1px' : `max(2px, ${(y.count / most) * 100}%)` }}
            />
          ))}
        </div>
        {/* Every year from a PC's width; the first and the last on a phone. */}
        <div className="mt-1 hidden gap-2.5 text-muted text-xs tabular-nums lg:flex">
          {years.map((y) => (
            <span key={y.year} className="min-w-0 flex-1 text-center">
              {y.year}
            </span>
          ))}
        </div>
        <div className="mt-1 flex justify-between text-muted text-xs tabular-nums lg:hidden">
          <span>{years[0]?.year}</span>
          {last > 0 ? <span>{years[last]?.year}</span> : null}
        </div>
      </div>
    </section>
  );
}

function PairList({
  first,
  second,
  summary,
  host,
  filteredCount,
  page,
  totalPages,
  rows,
  labels,
  locale,
  pair,
  day,
}: TalentPairProps & { pair: Pair; day: Intl.DateTimeFormat }) {
  const number = new Intl.NumberFormat(locale);
  const chips: { host: PairHost | null; label: string; count: number }[] = [
    { host: null, label: labels.filterAll, count: summary.videos },
    {
      host: 'first',
      label: fillTemplate(labels.filterHost, { name: first.name }),
      count: summary.byHost.first,
    },
    {
      host: 'second',
      label: fillTemplate(labels.filterHost, { name: second.name }),
      count: summary.byHost.second,
    },
    { host: 'others', label: labels.filterOthers, count: summary.byHost.others },
  ];
  const hostLabel = (rowHost: PairHost) =>
    rowHost === 'others'
      ? labels.hostOthers
      : fillTemplate(labels.hostOf, { name: rowHost === 'first' ? first.name : second.name });
  /**
   * Whose stream it is, in their name's colour (`pairNameColors`, readable on the whole
   * gradient). Someone else's is muted, like the date. No colour of their own: the
   * site's text colour.
   */
  const hostStyle = (rowHost: PairHost) => {
    if (rowHost === 'others') return { className: undefined, style: undefined };
    const nameColor = (rowHost === 'first' ? first : second).nameColor;
    return nameColor
      ? { className: undefined, style: { color: nameColor } }
      : { className: 'text-ink', style: undefined };
  };
  const shownFrom = (page - 1) * PAIR_PAGE_SIZE + 1;
  const shownTo = shownFrom + rows.length - 1;
  const remaining = Math.max(0, filteredCount - shownTo);
  const at = (target: number) =>
    `${talentPairHref(locale, pair, { host, page: target })}#${LIST_ID}`;

  return (
    <section
      id={LIST_ID}
      aria-labelledby="pair-list-heading"
      className="mt-11 scroll-mt-4 lg:mt-14"
    >
      <h2
        id="pair-list-heading"
        className="font-light text-[28px] leading-[1.3] tracking-[-0.03em] lg:text-4xl"
      >
        {labels.listHeading}
      </h2>

      <div
        role="group"
        aria-label={labels.filterAria}
        data-testid="pair-filter"
        className="mt-3.5 flex flex-wrap gap-1.5 lg:mt-4 lg:gap-2"
      >
        {chips
          .filter((chip) => chip.host === null || chip.count > 0)
          .map((chip) => {
            const current = chip.host === host;
            return (
              <Link
                key={chip.host ?? 'all'}
                href={talentPairHref(locale, pair, { host: chip.host })}
                aria-current={current ? 'page' : undefined}
                data-testid={`pair-filter-${chip.host ?? 'all'}`}
                className={cn(
                  linkFocus,
                  'inline-flex min-h-11 max-w-full items-center gap-1.5 rounded-control px-3 text-[13px] leading-snug transition-colors motion-reduce:transition-none lg:px-4 lg:text-sm',
                  current ? 'bg-ink text-on-accent' : 'bg-white/10 hover:bg-white/16',
                )}
              >
                <span className="min-w-0 break-keep [overflow-wrap:anywhere]">{chip.label}</span>
                <span className="text-[11px] tabular-nums opacity-80 lg:text-xs">
                  {number.format(chip.count)}
                </span>
              </Link>
            );
          })}
      </div>

      {page > 1 ? (
        <p className="mt-3 flex flex-wrap items-center gap-x-4 text-muted text-sm">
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
        </p>
      ) : null}

      <ol className="mt-3 lg:mt-4" data-testid="pair-rows">
        {rows.map((row) => {
          const length = row.durationMin > 0 ? formatDuration(row.durationMin, locale) : null;
          return (
            <li
              key={row.id}
              data-testid={`pair-row-${row.id}`}
              className="relative grid grid-cols-[128px_minmax(0,1fr)] gap-3 border-white/14 border-t py-3 lg:grid-cols-[192px_minmax(0,1fr)_auto] lg:items-center lg:gap-5 lg:py-3.5"
            >
              <VideoArt videoId={row.id} shape="wide" size="sm" />
              <span className="flex min-w-0 flex-col gap-0.5">
                <span className="text-muted text-xs lg:text-[13px]">
                  <time dateTime={row.startedAt}>{day.format(new Date(row.startedAt))}</time>
                  {labels.separator}
                  <span {...hostStyle(row.host)} data-testid={`pair-row-host-${row.id}`}>
                    {hostLabel(row.host)}
                  </span>
                </span>
                <a
                  href={`https://www.youtube.com/watch?v=${encodeURIComponent(row.id)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={cn(
                    linkFocus,
                    // The whole row is the link's to tap; the title names it.
                    'font-medium text-sm leading-normal [overflow-wrap:anywhere] after:absolute after:inset-0 hover:underline lg:text-base',
                  )}
                >
                  {row.title}
                  <span className="sr-only">{labels.newTab}</span>
                </a>
                {length ? <span className="text-muted text-xs lg:hidden">{length}</span> : null}
              </span>
              {length ? (
                <span className="hidden text-[13px] text-muted tabular-nums lg:block">
                  {length}
                </span>
              ) : null}
            </li>
          );
        })}
      </ol>

      {page < totalPages ? (
        <Link
          href={at(page + 1)}
          data-testid="pair-more"
          className={cn(
            linkFocus,
            'mt-3 flex min-h-12 items-center justify-center rounded-control px-6 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.5)] hover:bg-white/10 lg:mt-4 lg:inline-flex',
          )}
        >
          {fillTemplate(labels.more, { count: number.format(remaining) })}
        </Link>
      ) : null}
    </section>
  );
}

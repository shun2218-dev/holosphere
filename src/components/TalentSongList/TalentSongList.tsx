'use client';

import Form from 'next/form';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react';

import { ErrorBand } from '@/components/ui/ErrorBand';
import { Icon } from '@/components/ui/Icon';
import { LiveMessage } from '@/components/ui/LiveMessage';
import { SearchField } from '@/components/ui/SearchField';
import { VideoArt } from '@/components/VideoArt/VideoArt';
import type { Locale } from '@/i18n/config';
import { cn } from '@/utils/cn';
import { STICKY_BAND } from '@/utils/sticky-band';
import { fillTemplate } from '@/utils/template';

/** One song in the list, with every text already formatted. */
export interface SongRowView {
  id: string;
  title: string;
  /** 「オリジナル曲」「歌ってみた」「踊ってみた」 */
  kind: string;
  /** An original's kind is in the accent. */
  original: boolean;
  /** 「10月24日」, or a full date when the list isn't cut by year. */
  date: string;
  /** Someone else's channel; null on their own. */
  host: { label: string; href: string } | null;
  /** 「143.7万回」, or 「—」 for a hidden count. */
  views: string;
  /** Read out instead of 「—」. Null when the count is shown. */
  viewsHidden: string | null;
  /** 「+5.2万」 in the last 7 days (#432); null with no record 7 days ago (shown as 「—」). */
  gain: string | null;
  /** Null for a hidden count only. */
  milestone: {
    /** 「500万まで」 */
    label: string;
    /** 「あと356.3万」 */
    remaining: string;
    /** 0–1, from the milestone before. */
    progress: number;
    near: boolean;
    /** 「いまの伸びなら約13日」 on a song close to it with a gain; else null. */
    eta: string | null;
  } | null;
  /** The song's page, when it has 2 videos or more. */
  hub: { label: string; href: string } | null;
}

export interface SongGroupView {
  key: string;
  /** 「2026年」, or null for a list not cut by year. */
  heading: string | null;
  /** 「8本」: all of the group's songs in the list, shown yet or not. */
  count: string | null;
  rows: readonly SongRowView[];
}

export interface LinkChoice {
  id: string;
  label: string;
  href: string;
  active: boolean;
}

export interface TalentSongListProps {
  /**
   * The view (its URL). The rows start over when it changes; the controls stay, so
   * a focused tab, chip or sort keeps focus.
   */
  viewKey: string;
  /** Read out: 「歌の一覧」. */
  heading: string;
  locale: Locale;
  tabs: readonly (LinkChoice & { count: string })[];
  tabsLabel: string;
  /** Kinds, then solo/collab after a gap (`gapBefore`). */
  chips: readonly (LinkChoice & { count: string; gapBefore?: boolean })[];
  chipsLabel: string;
  sort: { label: string; options: readonly LinkChoice[] };
  search: {
    action: string;
    q: string;
    /** The rest of the state, kept by a search. */
    hidden: readonly [string, string][];
    label: string;
    submit: string;
    /** Names the × that empties the box. */
    clearText: string;
    /** What the search found, read out when it changes. */
    result?: string;
  };
  columns: { song: string; views: string; gain: string; milestone: string };
  /** 「この7日」 after a phone row's gain, and what 「—」 reads out as. */
  gainLabels: { window: string; none: string };
  /** The first batch of rows, by group. */
  groups: readonly SongGroupView[];
  /** All the rows in the list, sent or not. */
  total: number;
  /**
   * Where the next batches come from: the rows endpoint for this view, without
   * `from`. Null when the first batch is every row.
   */
  rowsHref?: string | null;
  /** 「もっと見る（あと{count}本）」 */
  moreLabel: string;
  /** Said when the next batch couldn't be loaded. */
  moreFailed: string;
  /** The button's label then: 「もう一度読み込む」 */
  moreRetry: string;
  /** When nothing matches: what to say, and how to clear the filters. */
  empty: { text: string; clear: { label: string; href: string } | null };
}

const FOCUS =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2';

/**
 * A talent's songs (#428), one tab at a time. The tabs, chips, sort and search are
 * links and a GET form (`next/form`), so the URL holds the view; they stick to the top while the
 * list scrolls, and stay mounted when the view changes, so focus stays on them.
 * The rows below start over with each view (see {@link SongRows}).
 */
export function TalentSongList({
  viewKey,
  heading,
  locale,
  tabs,
  tabsLabel,
  chips,
  chipsLabel,
  sort,
  search,
  columns,
  gainLabels,
  groups,
  total,
  rowsHref = null,
  moreLabel,
  moreFailed,
  moreRetry,
  empty,
}: TalentSongListProps) {
  const router = useRouter();
  const [searching, setSearching] = useState(search.q !== '');
  const phoneInput = useRef<HTMLInputElement>(null);

  // One form in the tab row on a PC, and one below it on a phone, opened by the
  // search button. Only one of them is ever displayed.
  const searchForm = (phone: boolean) => (
    <Form
      action={search.action}
      // Stay at the list, as the tabs and the chips beside it do.
      scroll={false}
      role="search"
      id={phone ? 'talent-songs-search-phone' : undefined}
      data-testid={phone ? 'talent-songs-search-phone' : 'talent-songs-search'}
      // The ring covers the border, so there is one line. The × and the button have their own.
      className="flex items-center gap-2 border border-white/25 pl-3 has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-focus has-[input:focus-visible]:-outline-offset-1 lg:w-[280px]"
    >
      {search.hidden.map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <Icon name="search" size="sm" />
      <SearchField
        inputRef={phone ? phoneInput : undefined}
        name="q"
        defaultValue={search.q}
        placeholder={search.label}
        aria-label={search.label}
        clearLabel={search.clearText}
        result={search.result}
        boxed
      />
      <button
        type="submit"
        className="-ml-2 min-h-11 min-w-11 shrink-0 px-3 text-muted text-sm hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus"
      >
        {search.submit}
      </button>
    </Form>
  );

  return (
    <section aria-labelledby="talent-songs-heading" data-testid="talent-songs">
      <h2 id="talent-songs-heading" className="sr-only">
        {heading}
      </h2>
      {/* The controls stick to the top, like the talent page's table of contents. */}
      <div data-testid="talent-songs-controls" className={STICKY_BAND}>
        <div className="flex items-end justify-between gap-4 border-white/18 border-b">
          <nav aria-label={tabsLabel} className="-mb-px min-w-0 overflow-x-auto">
            <ul className="flex gap-6 lg:gap-8">
              {tabs.map((tab) => (
                <li key={tab.id} className="shrink-0">
                  <Link
                    href={tab.href}
                    scroll={false}
                    aria-current={tab.active ? 'page' : undefined}
                    data-testid={`talent-songs-tab-${tab.id}`}
                    className={cn(
                      'flex min-h-12 items-center gap-1.5 text-lg',
                      FOCUS,
                      tab.active
                        ? 'text-ink shadow-[inset_0_-2px_0_var(--hs-accent)]'
                        : 'text-muted hover:text-ink',
                    )}
                  >
                    {tab.label}
                    <span className="tabular-nums">{tab.count}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          <button
            type="button"
            onClick={() => {
              setSearching(!searching);
              // Straight to the box, once it is there.
              if (!searching) requestAnimationFrame(() => phoneInput.current?.focus());
            }}
            aria-expanded={searching}
            // The box exists only while open, so only then does this point at it.
            aria-controls={searching ? 'talent-songs-search-phone' : undefined}
            aria-label={search.label}
            className={cn(
              'mb-1 flex min-h-11 min-w-11 items-center justify-center lg:hidden',
              FOCUS,
            )}
          >
            <Icon name="search" size="sm" />
          </button>
          <div className="mb-2 max-lg:hidden">{searchForm(false)}</div>
        </div>
        {searching ? <div className="pt-3 lg:hidden">{searchForm(true)}</div> : null}
        <div className="flex flex-col gap-3 py-3 lg:flex-row lg:items-center lg:justify-between">
          <ul
            aria-label={chipsLabel}
            className="-mx-5 flex gap-2 overflow-x-auto px-5 md:-mx-10 md:px-10 lg:mx-0 lg:flex-wrap lg:px-0"
          >
            {chips.map((chip) => (
              <li key={chip.id} className={cn('shrink-0', chip.gapBefore && 'ml-3 lg:ml-4')}>
                <Link
                  href={chip.href}
                  scroll={false}
                  aria-current={chip.active ? 'true' : undefined}
                  data-testid={`talent-songs-chip-${chip.id}`}
                  className={cn(
                    'flex min-h-11 items-center gap-1.5 px-4 text-sm',
                    FOCUS,
                    chip.active
                      ? 'bg-accent text-on-accent'
                      : 'bg-white/10 text-ink hover:bg-white/16',
                  )}
                >
                  {chip.active ? <Icon name="check" /> : null}
                  {chip.label}
                  <span className="tabular-nums">{chip.count}</span>
                </Link>
              </li>
            ))}
          </ul>
          <div className="relative flex shrink-0 items-center whitespace-nowrap text-sm lg:gap-2">
            {/* On a phone it lies over the select, so pressing it opens the select.
              The offset cancels the drawing's side margin, to line up with the chips.
              A colour set on an svg itself stays in forced-colours mode, so it's set there too. */}
            <Icon
              name="sort"
              size="md"
              className="pointer-events-none text-muted forced-colors:text-[CanvasText] max-lg:absolute max-lg:-left-[2.5px]"
            />
            <ul aria-label={sort.label} className="flex gap-4 max-lg:hidden">
              {sort.options.map((option) => (
                <li key={option.id}>
                  <Link
                    href={option.href}
                    scroll={false}
                    aria-current={option.active ? 'true' : undefined}
                    data-testid={`talent-songs-sort-${option.id}`}
                    className={cn(
                      'flex min-h-9 items-center underline-offset-4',
                      FOCUS,
                      option.active ? 'text-ink underline' : 'text-muted hover:text-ink',
                    )}
                  >
                    {option.label}
                  </Link>
                </li>
              ))}
            </ul>
            <select
              aria-label={sort.label}
              value={sort.options.find((option) => option.active)?.id}
              onChange={(event) => {
                const option = sort.options.find((o) => o.id === event.target.value);
                if (option) router.push(option.href, { scroll: false });
              }}
              className={cn(
                // `appearance-none`: Safari ignores the padding otherwise, and the icon would
                // lie over the text. It takes the browser's arrow away too.
                'min-h-9 appearance-none bg-transparent pr-6 pl-8 text-ink lg:hidden',
                FOCUS,
              )}
            >
              {sort.options.map((option) => (
                <option key={option.id} value={option.id} className="bg-page">
                  {option.label}
                </option>
              ))}
            </select>
            <Icon
              name="caret-down"
              className="pointer-events-none -ml-5 text-ink forced-colors:text-[CanvasText] lg:hidden"
            />
          </div>
        </div>
      </div>

      <SongRows
        key={viewKey}
        locale={locale}
        columns={columns}
        gainLabels={gainLabels}
        groups={groups}
        total={total}
        rowsHref={rowsHref}
        moreLabel={moreLabel}
        moreFailed={moreFailed}
        moreRetry={moreRetry}
        empty={empty}
      />
    </section>
  );
}

/** Rows shown at first, and added by each 「もっと見る」. */
const PER_PAGE_PHONE = 12;
const PER_PAGE_WIDE = 24;

/** Add a batch's groups; a year split across batches becomes one group again. */
function joinGroups(
  groups: readonly SongGroupView[],
  more: readonly SongGroupView[],
): SongGroupView[] {
  // Batches are cut by position, so a list that changed between two requests can
  // send a row again: keep its first place.
  const seen = new Set(groups.flatMap((group) => group.rows.map((row) => row.id)));
  const joined = [...groups];
  for (const group of more) {
    const rows = group.rows.filter((row) => !seen.has(row.id));
    for (const row of rows) seen.add(row.id);
    if (rows.length === 0) continue;
    const last = joined.at(-1);
    if (last && last.key === group.key) {
      joined[joined.length - 1] = { ...last, rows: [...last.rows, ...rows] };
    } else joined.push({ ...group, rows });
  }
  return joined;
}

/**
 * The rows of one view. Newest first, they are cut by year. It shows 12 rows on a
 * phone and 24 on a PC, and 「もっと見る」 adds as many again. The page sends the
 * first 96 rows; past them, 「もっと見る」 fetches the next 96 from `rowsHref` and
 * adds them, so no request carries the whole tab. When the button had focus, focus
 * moves on to the first new row.
 */
function SongRows({
  locale,
  columns,
  gainLabels,
  groups: firstBatch,
  total,
  rowsHref,
  moreLabel,
  moreFailed,
  moreRetry,
  empty,
}: Pick<
  TalentSongListProps,
  | 'locale'
  | 'columns'
  | 'gainLabels'
  | 'groups'
  | 'total'
  | 'moreLabel'
  | 'moreFailed'
  | 'moreRetry'
  | 'empty'
> & { rowsHref: string | null }) {
  const [groups, setGroups] = useState<readonly SongGroupView[]>(firstBatch);
  const [pages, setPages] = useState(1);
  const [loading, setLoading] = useState(false);
  /** How many times in a row the next batch failed; 0 once rows are added. */
  const [failed, setFailed] = useState(0);
  /**
   * Where the next batch starts, as the server counts rows: the first batch's
   * size, then each batch's `next`. Null once the server says nothing follows.
   * Kept apart from the rows shown, which a repeated row makes fewer.
   */
  const [cursor, setCursor] = useState<number | null>(() =>
    rowsHref ? firstBatch.reduce((sum, group) => sum + group.rows.length, 0) : null,
  );
  /** The list's length as the server last counted it; it can grow between batches. */
  const [length, setLength] = useState(total);
  const list = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const request = useRef<AbortController | null>(null);
  const sent = groups.reduce((sum, group) => sum + group.rows.length, 0);
  // All the rows there will be: the count while batches follow, at least one more
  // than are here; once they end, the rows here.
  const all = cursor === null ? sent : Math.max(length, sent + 1);
  const wide = Math.min(sent, PER_PAGE_WIDE * pages);
  const phone = Math.min(sent, PER_PAGE_PHONE * pages);
  const number = new Intl.NumberFormat(locale);

  // Hiding the page (a new view, or React's Activity when the reader leaves)
  // cancels a batch still on its way. Showing it again starts from a free button:
  // the cancelled request never cleared `loading` itself.
  useEffect(() => {
    setLoading(false);
    return () => request.current?.abort();
  }, []);

  // The first new row takes focus once it is on the page.
  const focusNext = useRef<number | null>(null);
  useEffect(() => {
    if (pages === 1 || focusNext.current === null) return;
    list.current
      ?.querySelector<HTMLElement>(`[data-song-row="${focusNext.current}"] [data-song-title]`)
      ?.focus();
    focusNext.current = null;
  }, [pages]);

  // The band goes above the button. Scroll by as much as it pushes the button down, so
  // the button stays under the finger or the pointer that pressed it.
  const buttonTop = useRef<number | null>(null);
  useLayoutEffect(() => {
    const before = buttonTop.current;
    buttonTop.current = null;
    if (failed === 0 || before === null || !button.current) return;
    const moved = button.current.getBoundingClientRect().top - before;
    if (moved !== 0) window.scrollBy(0, moved);
  }, [failed]);

  const showMore = async () => {
    if (loading) return;
    const isWide = window.matchMedia?.('(min-width: 1024px)').matches ?? false;
    const shown = isWide ? wide : phone;
    // Every sent row is shown: fetch the next batch first.
    if (shown >= sent && rowsHref && cursor !== null) {
      const controller = new AbortController();
      request.current = controller;
      // A failure stays on the page until this one ends, so nothing jumps.
      setLoading(true);
      try {
        const response = await fetch(`${rowsHref}&from=${cursor}`, {
          signal: controller.signal,
        });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const batch = (await response.json()) as {
          groups: SongGroupView[];
          next: number | null;
          total: number;
        };
        const joined = joinGroups(groups, batch.groups);
        const added = joined.reduce((sum, group) => sum + group.rows.length, 0) - sent;
        setGroups(joined);
        setCursor(batch.next);
        if (typeof batch.total === 'number') setLength(batch.total);
        // Only rows already here: nothing new to show yet.
        if (added === 0) {
          setFailed(0);
          return;
        }
      } catch {
        if (controller.signal.aborted) return;
        const top = button.current?.getBoundingClientRect().top ?? -1;
        // Someone who scrolled away isn't moved.
        buttonTop.current = top >= 0 && top < window.innerHeight ? top : null;
        setFailed((count) => count + 1);
        return;
      } finally {
        if (request.current === controller) request.current = null;
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    // Also when the rows were already here: a failure on a PC, then a narrower window.
    setFailed(0);
    // Only a reader still on the button is moved: one who went elsewhere stays.
    focusNext.current = document.activeElement === button.current ? shown : null;
    setPages((count) => count + 1);
  };

  if (total === 0 || sent === 0) {
    return (
      <div data-testid="talent-songs-empty" className="mt-8 flex flex-col items-start gap-3">
        <p className="text-muted">{empty.text}</p>
        {empty.clear ? (
          <Link
            href={empty.clear.href}
            scroll={false}
            className={cn('text-accent underline underline-offset-4', FOCUS)}
          >
            {empty.clear.label}
          </Link>
        ) : null}
      </div>
    );
  }

  let start = 0;
  const shownGroups = groups.map((group) => {
    const first = start;
    start += group.rows.length;
    return { group, first };
  });
  // Only a size with every sent row shown has to fetch, so only there did it fail.
  const failedAt = (shown: number) => failed > 0 && shown >= sent;
  const label = (shown: number) =>
    failedAt(shown)
      ? moreRetry
      : fillTemplate(moreLabel, { count: number.format(Math.max(0, all - shown)) });

  return (
    <>
      <div
        aria-hidden="true"
        className={cn('mt-4 grid gap-x-6 text-muted text-xs max-lg:hidden', ROW_COLUMNS)}
      >
        <span className="col-start-2">{columns.song}</span>
        <span className="text-right">{columns.views}</span>
        <span className="text-right">{columns.gain}</span>
        <span>{columns.milestone}</span>
      </div>
      <div ref={list} className="flex flex-col">
        {shownGroups.map(({ group, first }) =>
          first >= wide ? null : (
            <Fragment key={group.key}>
              {group.heading ? (
                <h3
                  className={cn(
                    'mt-10 mb-3 flex items-baseline gap-2.5 font-light text-[28px] tracking-[-0.02em] lg:text-4xl',
                    first >= phone && 'max-lg:hidden',
                  )}
                >
                  {group.heading}
                  {group.count ? (
                    <span className="text-muted text-sm tracking-normal">{group.count}</span>
                  ) : null}
                </h3>
              ) : null}
              <ul className={cn(!group.heading && 'mt-3')}>
                {group.rows.map((row, index) =>
                  first + index >= wide ? null : (
                    <SongRow
                      key={row.id}
                      row={row}
                      gainLabels={gainLabels}
                      index={first + index}
                      className={cn(first + index >= phone && 'max-lg:hidden')}
                    />
                  ),
                )}
              </ul>
            </Fragment>
          ),
        )}
      </div>
      {/* On each size, the button is there while that size has rows to show. */}
      {phone < all || wide < all ? (
        <div className={cn('mt-8', phone >= all && 'max-lg:hidden', wide >= all && 'lg:hidden')}>
          <LiveMessage turn={failed} busy={loading} data-testid="talent-songs-more-status">
            {failed > 0 ? (
              <ErrorBand
                busy={loading}
                className={cn(
                  'mb-4',
                  !failedAt(phone) && 'max-lg:hidden',
                  !failedAt(wide) && 'lg:hidden',
                )}
              >
                {moreFailed}
              </ErrorBand>
            ) : null}
          </LiveMessage>
          <button
            ref={button}
            type="button"
            data-testid="talent-songs-more"
            onClick={showMore}
            aria-busy={loading || undefined}
            className={cn(MORE, FOCUS)}
          >
            <span className="relative">
              <span className="lg:hidden">{label(phone)}</span>
              <span className="max-lg:hidden">{label(wide)}</span>
              <span
                aria-hidden="true"
                className="link-pending-ring"
                data-pending={loading ? '' : undefined}
              />
            </span>
          </button>
        </div>
      ) : null}
    </>
  );
}

/**
 * Row links stop below the sticky tabs and chips when focus scrolls to them, so
 * the focused link is never hidden under the bar (WCAG 2.4.11). The bar is 223px at its
 * tallest: a phone with the search open. The rest is for the focus ring.
 */
const BELOW_BAR = 'scroll-mt-60';

const MORE =
  'inline-flex min-h-12 items-center justify-center px-6 text-sm shadow-[inset_0_0_0_1px_rgb(255_255_255/0.5)] hover:bg-white/5 max-lg:w-full';

/** A PC row: picture, song, views, the last 7 days, the next milestone. */
const ROW_COLUMNS = 'grid-cols-[160px_minmax(0,1fr)_128px_96px_210px]';

function SongRow({
  row,
  gainLabels,
  index,
  className,
}: {
  row: SongRowView;
  gainLabels: TalentSongListProps['gainLabels'];
  index: number;
  className?: string;
}) {
  // 「—」 with no record 7 days ago, read out as such.
  const gain = row.gain ?? (
    <>
      <span aria-hidden="true">—</span>
      <span className="sr-only">{gainLabels.none}</span>
    </>
  );
  const youtube = `https://www.youtube.com/watch?v=${row.id}`;
  return (
    <li
      data-testid={`talent-song-${row.id}`}
      data-song-row={index}
      className={cn(
        'grid grid-cols-[120px_minmax(0,1fr)] gap-x-3.5 gap-y-2 border-white/12 border-t py-4 sm:grid-cols-[160px_minmax(0,1fr)] lg:grid-cols-[160px_minmax(0,1fr)_128px_96px_210px] lg:items-center lg:gap-x-6',
        className,
      )}
    >
      <a
        href={youtube}
        target="_blank"
        rel="noopener noreferrer"
        // The title beside it is the same link, for the keyboard.
        tabIndex={-1}
        aria-label={row.title}
        className={cn('row-span-3 self-start lg:row-span-1 lg:self-center', BELOW_BAR)}
      >
        <VideoArt videoId={row.id} shape="wide" size="sm" />
      </a>
      <div className="min-w-0">
        <a
          href={youtube}
          target="_blank"
          rel="noopener noreferrer"
          data-song-title=""
          className={cn(
            'line-clamp-2 font-medium leading-normal transition-colors hover:text-accent motion-reduce:transition-none',
            FOCUS,
            BELOW_BAR,
          )}
        >
          {row.title}
        </a>
        <p className="mt-0.5 text-[13px] text-muted leading-[1.6]">
          <span className={row.original ? 'text-accent' : 'text-white/90'}>{row.kind}</span>
          <span className="tabular-nums">・{row.date}</span>
          {row.host ? (
            <>
              ・
              <Link
                href={row.host.href}
                className={cn('hover:text-ink hover:underline', FOCUS, BELOW_BAR)}
              >
                {row.host.label}
              </Link>
            </>
          ) : null}
        </p>
        {row.hub ? <HubLink hub={row.hub} className="mt-1 max-lg:hidden" /> : null}
      </div>
      <p
        className="col-start-2 font-light text-xl tabular-nums leading-none lg:col-start-auto lg:text-right lg:text-2xl"
        data-testid={`talent-song-views-${row.id}`}
      >
        {row.viewsHidden ? (
          <>
            <span aria-hidden="true">{row.views}</span>
            <span className="sr-only">{row.viewsHidden}</span>
          </>
        ) : (
          row.views
        )}
        {/* A phone has no column for it: it follows the views. */}
        <span className="ml-2.5 inline-block whitespace-nowrap text-[13px] text-accent tracking-normal lg:hidden">
          {row.gain === null ? (
            // 「この7日の記録なし」 already says which 7 days: the window is for the eye only.
            <>
              <span aria-hidden="true">— {gainLabels.window}</span>
              <span className="sr-only">{gainLabels.none}</span>
            </>
          ) : (
            `${row.gain} ${gainLabels.window}`
          )}
        </span>
      </p>
      <p
        className="text-[13px] text-accent tabular-nums max-lg:hidden lg:text-right"
        data-testid={`talent-song-gain-${row.id}`}
      >
        {gain}
      </p>
      <div className="col-start-2 lg:col-start-auto">
        {row.milestone ? (
          <div data-testid={`talent-song-milestone-${row.id}`}>
            <p className="flex flex-wrap gap-x-3 text-[12px] tabular-nums">
              <span className="text-muted">{row.milestone.label}</span>
              <span>{row.milestone.remaining}</span>
            </p>
            <div aria-hidden="true" className="mt-1.5 h-[3px] w-full max-w-[210px] bg-white/15">
              <div
                className={cn('h-full', row.milestone.near ? 'bg-accent' : 'bg-white/40')}
                style={{ width: `${Math.floor(row.milestone.progress * 100)}%` }}
              />
            </div>
            {row.milestone.eta ? (
              <p className="mt-1 text-[12px] text-accent">{row.milestone.eta}</p>
            ) : null}
          </div>
        ) : null}
      </div>
      {row.hub ? <HubLink hub={row.hub} className="col-span-2 mt-1 lg:hidden" /> : null}
    </li>
  );
}

function HubLink({ hub, className }: { hub: { label: string; href: string }; className?: string }) {
  return (
    <Link
      href={hub.href}
      className={cn(
        'inline-flex min-h-6 items-center text-[13px] text-accent underline-offset-4 hover:underline',
        FOCUS,
        BELOW_BAR,
        className,
      )}
    >
      {hub.label}
    </Link>
  );
}

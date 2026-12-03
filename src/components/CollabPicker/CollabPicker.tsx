'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';

import { useCollabBranch } from '@/components/CollabBranch/CollabBranch';

import { TalentAvatar, type TalentAvatarProps } from '@/components/TalentAvatar/TalentAvatar';
import { Icon } from '@/components/ui/Icon';
import { matchesTalentQuery } from '@/domain/talent/talent-directory';
import { talentNameColor } from '@/domain/talent/talent-theme';
import { talentCollabHref } from '@/domain/talent/talent-view';
import { BRANCH_LABELS, BRANCHES, type BranchId } from '@/domain/types';
import type { Locale } from '@/i18n/config';
import type { Dictionary } from '@/i18n/types';
import { cn } from '@/utils/cn';
import { fillTemplate } from '@/utils/template';

export type CollabPickerLabels = Dictionary['collabView']['picker'];

export interface PickerTalent {
  id: string;
  /** In the page's language. */
  label: string;
  /** Both names are searched, whatever the page's language (`matchesTalentQuery`). */
  name: string;
  nameJp?: string | null;
  /** Their colour (hex). */
  color: string;
  branch: BranchId;
  picture?: TalentAvatarProps['picture'];
}

export interface CollabPickerProps {
  /** In the order to show them: the roster's. */
  talents: readonly PickerTalent[];
  /** Who is in the middle of the map, or null. */
  selectedId: string | null;
  /** `?q=`: the search sent without JavaScript. */
  initialQuery?: string;
  /** 「1人を選ぶと、…」, between the search and the branches. */
  intro: string;
  labels: CollabPickerLabels;
  locale: Locale;
  className?: string;
}

/** Ten to a row from `md`, sixteen from `lg`: two rows of each before 「すべてを出す」. */
const TWO_ROWS_MD = 20;
const TWO_ROWS_LG = 32;

const FOCUS =
  'hover:text-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus';

/** At least 44px each way, so 「ID 9」 is as easy to tap as the rest. */
const TAB = `inline-flex min-h-11 min-w-11 items-center justify-center ${FOCUS}`;

/** A PC only: a phone scrolls through everyone. (`cn` can't override a display.) */
const MORE = `mt-2 hidden min-h-11 items-center text-sm underline decoration-1 underline-offset-4 md:inline-flex ${FOCUS}`;

/**
 * Choosing who goes in the middle of the collab map (#418): a name search, the
 * branches, and everyone's avatar. Each avatar is a link to `?talent=`, so the
 * choice is in the URL and works without JavaScript; the search and the branches
 * only narrow the avatars, here in the browser. A PC shows two rows until
 * 「すべてを出す」; a phone scrolls them sideways.
 *
 * Without JavaScript the search is a `GET` form: the page reads `?q=` back as
 * `initialQuery`, so it narrows the list all the same.
 *
 * Inside a `CollabBranchProvider` the branch tabs are shared, so they also filter
 * the whole-roster graph below; outside one they keep their own state.
 */
export function CollabPicker({
  talents,
  selectedId,
  initialQuery = '',
  intro,
  labels,
  locale,
  className,
}: CollabPickerProps) {
  const [query, setQuery] = useState(initialQuery);
  const shared = useCollabBranch();
  const [ownBranch, setOwnBranch] = useState<BranchId | null>(null);
  const branch = shared ? shared.branch : ownBranch;
  const setBranch = shared ? shared.setBranch : setOwnBranch;
  const [expanded, setExpanded] = useState(false);
  const listRef = useRef<HTMLUListElement>(null);
  const number = new Intl.NumberFormat(locale);

  const named = talents.filter((talent) => matchesTalentQuery(talent, query));
  const shown = branch ? named.filter((talent) => talent.branch === branch) : named;
  // A search shows every match: there are only a few. A chosen talent past the first
  // two rows is shown too — derived, not state, because choosing someone on the map
  // keeps this component and only changes `selectedId`. Two rows are 20 on `md` and
  // 32 on `lg`: the 21st–32nd only add a row on `md`; from the 33rd, everyone shows.
  const selectedIndex = shown.findIndex((talent) => talent.id === selectedId);
  const selectedFar = selectedIndex >= TWO_ROWS_LG;
  const mdRows = selectedIndex >= TWO_ROWS_MD && !selectedFar ? TWO_ROWS_LG : TWO_ROWS_MD;
  const collapsed = !expanded && !query.trim() && !selectedFar;

  // On a phone the avatars scroll sideways: bring the chosen one to the middle, so
  // the person in the middle of the map is also in view here. Only sideways — the
  // page itself stays where it is.
  useEffect(() => {
    const list = listRef.current;
    if (!list || !selectedId || list.scrollWidth <= list.clientWidth) return;
    const item = list.querySelector<HTMLElement>(`[data-talent-id="${CSS.escape(selectedId)}"]`);
    if (!item) return;
    const listBox = list.getBoundingClientRect();
    const itemBox = item.getBoundingClientRect();
    list.scrollLeft += itemBox.left - listBox.left - (list.clientWidth - itemBox.width) / 2;
  }, [selectedId]);
  const withCount = (label: string, count: number) =>
    fillTemplate(labels.withCount, { label, count: number.format(count) });
  const inputId = 'collab-picker-q';

  return (
    <div className={className} data-testid="collab-picker">
      <form
        method="GET"
        action={`/${locale}/talents`}
        role="search"
        aria-label={labels.searchLabel}
        onSubmit={(event) => event.preventDefault()}
        className="flex w-full items-center gap-3 border-accent border-b-2 md:gap-6"
      >
        <input type="hidden" name="view" value="collab" />
        {selectedId ? <input type="hidden" name="talent" value={selectedId} /> : null}
        <label htmlFor={inputId} className="sr-only">
          {labels.searchLabel}
        </label>
        <input
          id={inputId}
          type="search"
          name="q"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={labels.searchPlaceholder}
          autoComplete="off"
          className="min-w-0 flex-1 appearance-none bg-transparent pt-2 pb-1.5 font-light text-[36px] text-ink leading-[1.3] tracking-[-0.03em] placeholder:text-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-4 md:pb-2.5 md:text-[64px] md:leading-[1.15]"
          data-testid="collab-picker-input"
        />
        <button
          type="submit"
          aria-label={labels.searchSubmit}
          className="grid size-11 shrink-0 place-items-center rounded-full bg-accent text-on-accent transition hover:brightness-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-4 motion-reduce:transition-none md:size-12"
        >
          <Icon name="search" size="lg" />
        </button>
      </form>

      <p className="mt-2.5 text-muted text-sm md:mt-3.5 md:text-[15px]">{intro}</p>

      <div
        role="group"
        aria-label={labels.branchGroup}
        className="mt-2 flex flex-wrap gap-x-5 text-[15px] tabular-nums md:mt-4 md:gap-x-7 md:text-base"
      >
        {([null, ...BRANCHES] as const).map((option) => {
          const active = option === branch;
          const count = option ? named.filter((t) => t.branch === option).length : named.length;
          return (
            <button
              key={option ?? 'all'}
              type="button"
              onClick={() => setBranch(option)}
              aria-pressed={active}
              data-testid={`collab-picker-branch-${option ?? 'all'}`}
              className={cn(TAB, active && 'text-accent underline decoration-1 underline-offset-8')}
            >
              {withCount(option ? BRANCH_LABELS[option] : labels.allBranches, count)}
            </button>
          );
        })}
      </div>

      {shown.length === 0 ? (
        <p className="mt-4 text-muted" data-testid="collab-picker-empty">
          {labels.noMatch}
        </p>
      ) : (
        <ul
          id="collab-picker-list"
          ref={listRef}
          aria-label={labels.listAria}
          className="-mr-5 mt-4 flex gap-3 overflow-x-auto pr-5 pb-1 md:mr-0 md:grid md:grid-cols-10 md:gap-x-2 md:gap-y-[18px] md:overflow-visible md:pr-0 md:pb-0 lg:grid-cols-16"
          data-testid="collab-picker-list"
        >
          {shown.map((talent, index) => {
            const selected = talent.id === selectedId;
            return (
              <li
                key={talent.id}
                data-talent-id={talent.id}
                className={cn(
                  'flex w-14 shrink-0 md:w-auto',
                  collapsed && index >= TWO_ROWS_LG && 'md:hidden',
                  collapsed && index >= mdRows && index < TWO_ROWS_LG && 'md:hidden lg:flex',
                )}
              >
                <Link
                  href={talentCollabHref(locale, talent.id)}
                  aria-current={selected ? 'true' : undefined}
                  data-testid={`collab-picker-${talent.id}`}
                  className="group flex min-w-0 flex-1 flex-col items-center gap-1 rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus md:gap-1.5"
                >
                  <span
                    className="block size-[52px] rounded-full md:size-14"
                    style={
                      selected
                        ? {
                            boxShadow: '0 0 0 2px var(--color-page), 0 0 0 4px var(--color-accent)',
                          }
                        : undefined
                    }
                  >
                    <TalentAvatar picture={talent.picture} color={talent.color} size="fill" />
                  </span>
                  <span
                    className="block max-w-full truncate text-[10px] leading-[1.3] group-hover:underline md:text-[11px]"
                    style={{ color: talentNameColor(talent.color) ?? undefined }}
                  >
                    {talent.label}
                  </span>
                  {selected ? <span className="sr-only">{labels.selected}</span> : null}
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      {/* The count after a search or a branch tab, for screen readers. */}
      <p className="sr-only" aria-live="polite" data-testid="collab-picker-count">
        {fillTemplate(labels.resultCount, { count: number.format(shown.length) })}
      </p>
      {shown.length > 0 ? (
        <p className="mt-1.5 text-muted text-xs md:hidden">
          {fillTemplate(labels.scrollHint, { count: number.format(shown.length) })}
        </p>
      ) : null}
      {collapsed && shown.length > mdRows ? (
        <button
          type="button"
          onClick={() => setExpanded(true)}
          aria-controls="collab-picker-list"
          className={cn(MORE, shown.length <= TWO_ROWS_LG && 'lg:hidden')}
          data-testid="collab-picker-show-all"
        >
          {fillTemplate(labels.showAll, { count: number.format(shown.length) })}
        </button>
      ) : null}
      {expanded && !query.trim() && !selectedFar && shown.length > mdRows ? (
        <button
          type="button"
          onClick={() => setExpanded(false)}
          className={cn(MORE, shown.length <= TWO_ROWS_LG && 'lg:hidden')}
          data-testid="collab-picker-show-fewer"
        >
          {labels.showFewer}
        </button>
      ) : null}
    </div>
  );
}

'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';

import { LinkPendingRing } from '@/components/LinkPendingRing/LinkPendingRing';
import { TalentAvatar, type TalentAvatarProps } from '@/components/TalentAvatar/TalentAvatar';
import { Icon } from '@/components/ui/Icon';
import { matchesTalentQuery } from '@/domain/talent/talent-directory';
import { talentNameColor } from '@/domain/talent/talent-theme';
import { talentCollabHref, talentViewHref } from '@/domain/talent/talent-view';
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
  /** `?all=1`: 「すべてを出す」 followed without JavaScript. */
  initialExpanded?: boolean;
  /**
   * 「タレントを1人選ぶと、…」, between the search and the branches. Left out beside the empty
   * map (#491), whose heading says it.
   */
  intro?: string;
  /**
   * Beside the empty map on a PC (#491): a smaller search box, and five avatars to a row
   * (four rows before 「すべてを出す」). A phone and a tablet are the same either way.
   */
  compact?: boolean;
  labels: CollabPickerLabels;
  locale: Locale;
  className?: string;
}

/** Ten to a row from `md`, sixteen from `lg`: two rows of each before 「すべてを出す」. */
const TWO_ROWS_MD = 20;
const TWO_ROWS_LG = 32;
/** {@link CollabPickerProps.compact} on `lg`: five to a row, four rows. */
const COMPACT_ROWS_LG = 20;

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
 * The branch tabs only narrow the avatars here, so they are this component's state.
 */
export function CollabPicker({
  talents,
  selectedId,
  initialQuery = '',
  initialExpanded = false,
  intro,
  compact = false,
  labels,
  locale,
  className,
}: CollabPickerProps) {
  const [query, setQuery] = useState(initialQuery);
  const [branch, setBranch] = useState<BranchId | null>(null);
  const [expanded, setExpanded] = useState(initialExpanded);
  const listRef = useRef<HTMLUListElement>(null);
  const tier = useBreakpoint();
  const number = new Intl.NumberFormat(locale);

  const named = talents.filter((talent) => matchesTalentQuery(talent, query));
  const shown = branch ? named.filter((talent) => talent.branch === branch) : named;
  // A search shows every match: there are only a few. A chosen talent past the first
  // two rows is shown too — derived, not state, because choosing someone on the map
  // keeps this component and only changes `selectedId`. Two rows are 20 on `md` and
  // 32 on `lg`: the 21st–32nd only add a row on `md`; from the 33rd, everyone shows.
  // Compact, `lg` shows 20 too, so from the 21st everyone shows.
  const lgRows = compact ? COMPACT_ROWS_LG : TWO_ROWS_LG;
  const selectedIndex = shown.findIndex((talent) => talent.id === selectedId);
  const selectedFar = selectedIndex >= lgRows;
  const mdRows = selectedIndex >= TWO_ROWS_MD && !selectedFar ? lgRows : TWO_ROWS_MD;
  const collapsed = !expanded && !query.trim() && !selectedFar;

  // Following a partner on the map changes only `selectedId`. If the search or the
  // branch tab would hide the new choice, clear them, so the chosen talent is always
  // in the list (and marked `aria-current`).
  const lastSelected = useRef(selectedId);
  useEffect(() => {
    if (lastSelected.current === selectedId) return;
    lastSelected.current = selectedId;
    const chosen = talents.find((talent) => talent.id === selectedId);
    if (!chosen) return;
    if (!matchesTalentQuery(chosen, query)) setQuery('');
    if (branch && chosen.branch !== branch) setBranch(null);
  }, [selectedId, talents, query, branch]);

  // On a phone the avatars scroll sideways: bring the chosen one to the middle, so
  // the person in the middle of the map is also in view here. Only sideways — the
  // page itself stays where it is. Runs after every render until it has happened for
  // this choice, because clearing a filter above first has to show them.
  const scrolledTo = useRef<string | null>(null);
  useEffect(() => {
    const list = listRef.current;
    if (!list || !selectedId || scrolledTo.current === selectedId) return;
    const item = list.querySelector<HTMLElement>(`[data-talent-id="${CSS.escape(selectedId)}"]`);
    if (!item) return;
    scrolledTo.current = selectedId;
    if (list.scrollWidth <= list.clientWidth) return;
    const listBox = list.getBoundingClientRect();
    const itemBox = item.getBoundingClientRect();
    list.scrollLeft += itemBox.left - listBox.left - (list.clientWidth - itemBox.width) / 2;
  });

  // How many avatars are on screen: everyone on a phone (they scroll), two rows on a
  // PC until 「すべてを出す」.
  const visible = !collapsed
    ? shown.length
    : Math.min(shown.length, tier === 'lg' ? lgRows : tier === 'md' ? mdRows : shown.length);
  // Without JavaScript 「すべてを出す」 is a link to `?all=1`; with it, the list opens here.
  const here = selectedId ? talentCollabHref(locale, selectedId) : talentViewHref(locale, 'collab');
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
          className={cn(
            'min-w-0 flex-1 appearance-none bg-transparent pt-2 pb-1.5 font-light text-[36px] text-ink leading-[1.3] tracking-[-0.03em] placeholder:text-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-4 md:pb-2.5 md:text-[64px] md:leading-[1.15]',
            compact && 'lg:pb-1.5 lg:text-[36px] lg:leading-[1.3]',
          )}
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

      {intro ? <p className="mt-2.5 text-muted text-sm md:mt-3.5 md:text-[15px]">{intro}</p> : null}

      <div
        role="group"
        aria-label={labels.branchGroup}
        className={cn(
          'mt-2 flex flex-wrap gap-x-5 text-[15px] tabular-nums md:mt-4 md:gap-x-7 md:text-base',
          compact && 'lg:gap-x-5',
        )}
      >
        {([null, ...BRANCHES] as const).map((option) => {
          const active = option === branch;
          // Everyone in the list, unlike `/talents`, whose tabs count only active
          // people (#429). Here the list itself includes people who graduated:
          // their past collabs are on the map. So each tab says how many avatars
          // choosing it shows, and leaving them out would make the two disagree.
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
          className={cn(
            '-mr-5 mt-4 flex gap-3 overflow-x-auto pr-5 pb-1 md:mr-0 md:grid md:grid-cols-10 md:gap-x-2 md:gap-y-[18px] md:overflow-visible md:pr-0 md:pb-0',
            compact ? 'lg:grid-cols-5 lg:gap-x-3' : 'lg:grid-cols-16',
          )}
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
                  collapsed && index >= lgRows && 'md:hidden',
                  collapsed && index >= mdRows && index < lgRows && 'md:hidden lg:flex',
                )}
              >
                <Link
                  href={talentCollabHref(locale, talent.id)}
                  aria-current={selected ? 'true' : undefined}
                  data-testid={`collab-picker-${talent.id}`}
                  className="group relative flex min-w-0 flex-1 flex-col items-center gap-1 rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus md:gap-1.5"
                >
                  <span
                    className="relative block size-[52px] rounded-full md:size-14"
                    style={
                      selected
                        ? {
                            boxShadow: '0 0 0 2px var(--color-page), 0 0 0 4px var(--color-accent)',
                          }
                        : undefined
                    }
                  >
                    <TalentAvatar picture={talent.picture} color={talent.color} size="fill" />
                    {/* While this person's map loads (#490). */}
                    <LinkPendingRing placement="corner" />
                  </span>
                  <span
                    className="block max-w-full truncate text-[10px] leading-[1.3] group-hover:underline md:text-[11px]"
                    style={{ color: talentNameColor(talent.color) ?? undefined }}
                  >
                    {talent.label}
                  </span>
                  {/* `relative` on the link keeps this inside the scrolling row: an
                      absolute box with no positioned parent would widen the page. */}
                  {selected ? <span className="sr-only">{labels.selected}</span> : null}
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      {/* The count after a search or a branch tab, for screen readers: how many
          match, and how many of them are on screen while the list is closed. */}
      <p className="sr-only" aria-live="polite" data-testid="collab-picker-count">
        {visible < shown.length
          ? fillTemplate(labels.resultCountPartial, {
              count: number.format(shown.length),
              visible: number.format(visible),
            })
          : fillTemplate(labels.resultCount, { count: number.format(shown.length) })}
      </p>
      {shown.length > 0 ? (
        <p className="mt-1.5 text-muted text-xs md:hidden">
          {fillTemplate(labels.scrollHint, { count: number.format(shown.length) })}
        </p>
      ) : null}
      {collapsed && shown.length > mdRows ? (
        <a
          href={`${here}&all=1#collab-picker-list`}
          onClick={(event) => {
            event.preventDefault();
            setExpanded(true);
          }}
          aria-controls="collab-picker-list"
          className={cn(MORE, shown.length <= lgRows && 'lg:hidden')}
          data-testid="collab-picker-show-all"
        >
          {fillTemplate(labels.showAll, { count: number.format(shown.length) })}
        </a>
      ) : null}
      {expanded && !query.trim() && !selectedFar && shown.length > mdRows ? (
        <a
          href={`${here}#collab-picker-list`}
          onClick={(event) => {
            event.preventDefault();
            setExpanded(false);
          }}
          aria-controls="collab-picker-list"
          className={cn(MORE, shown.length <= lgRows && 'lg:hidden')}
          data-testid="collab-picker-show-fewer"
        >
          {labels.showFewer}
        </a>
      ) : null}
    </div>
  );
}

/** Tailwind's `md` (48rem) and `lg` (64rem); a phone until the browser says otherwise. */
function useBreakpoint(): 'phone' | 'md' | 'lg' {
  const [tier, setTier] = useState<'phone' | 'md' | 'lg'>('phone');
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const md = window.matchMedia('(min-width: 48rem)');
    const lg = window.matchMedia('(min-width: 64rem)');
    const update = () => setTier(lg.matches ? 'lg' : md.matches ? 'md' : 'phone');
    update();
    md.addEventListener('change', update);
    lg.addEventListener('change', update);
    return () => {
      md.removeEventListener('change', update);
      lg.removeEventListener('change', update);
    };
  }, []);
  return tier;
}

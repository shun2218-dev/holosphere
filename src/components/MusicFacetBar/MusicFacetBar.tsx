import Link from 'next/link';

import { Icon } from '@/components/ui/Icon';
import { BRANCH_LABELS, BRANCHES } from '@/domain/types';
import {
  DEFAULT_FORMATS,
  MUSIC_CATEGORIES,
  MUSIC_FORMATS,
  MUSIC_MODES,
  type MusicFacetCounts,
  type MusicFilter,
} from '@/domain/video/music';
import { musicHiddenFormParams, musicHrefAt } from '@/domain/video/video-url';
import type { Locale } from '@/i18n/config';
import type { Dictionary } from '@/i18n/types';
import { cn } from '@/utils/cn';

/**
 * The catalog's filter (issues #155, #708): groups of checkboxes, each a real `<Link>`, so
 * every choice is a plain URL navigation and the URL stays the single source of truth.
 *
 * Rules:
 *   - A video shows when it is any of a group's checked values. A group with nothing
 *     checked lets every video through.
 *   - Changing a choice always goes back to page 1 (the page-reset rule).
 *   - The number is how many videos are that value under the other groups' choices, so a
 *     group's checked values add up to the list.
 *   - A checked choice has a tick and an sr-only hint: never colour alone. No
 *     `aria-current`, which is for one item of a set, and several can be checked.
 *   - A choice without videos is hidden, unless it is checked, so it can always be taken
 *     out. With nothing to choose or clear, the whole filter is hidden.
 *   - "Clear" shows when the choices differ from the first view. It keeps the search text
 *     (clearing that belongs to the search box).
 *   - Below `lg` the choices are behind a button, with what is checked beside it. The button
 *     is a `<details>` and CSS shows what follows it, so the choices are written once and
 *     no client code is needed. Next keeps the element after a choice, so it stays open.
 *   - The links are `nofollow`: every combination is another address of the same list, and
 *     its canonical page is `/music`.
 */
export type MusicFacetBarLabels = Dictionary['music']['facets'];

export interface MusicFacetBarProps {
  /** Locale segment for hrefs. */
  lang: string;
  /** Current URL state. */
  filter: MusicFilter;
  /** Precomputed counts (`buildFacetCounts`) for the current state. */
  counts: MusicFacetCounts;
  /**
   * Root the hrefs point at. Defaults to the catalog (`/{lang}/music`).
   */
  basePath?: string;
  /** Locale-resolved strings. Defaults to English so the component stands alone. */
  labels?: MusicFacetBarLabels;
  /** Active locale — drives `Intl` number formatting of the counts. */
  locale?: Locale;
  className?: string;
}

export const DEFAULT_LABELS: MusicFacetBarLabels = {
  filtersAria: 'Music filters',
  toggle: 'Filter',
  nothingChosen: 'All',
  formatGroup: 'Video type',
  typeGroup: 'Song type',
  modeGroup: 'People',
  branchGroup: 'Branch',
  formatVideo: 'Regular videos',
  formatShorts: 'Shorts',
  formatKaraoke: 'Karaoke streams',
  typeCover: 'Covers',
  typeOriginal: 'Originals',
  modeSolo: 'Solo',
  modeCollab: 'Collab',
  selectedHint: 'Selected — select again to remove',
  clearAll: 'Clear all filters',
};

interface Choice {
  key: string;
  label: string;
  count: number;
  checked: boolean;
  /** The filter this choice leads to (page implicitly reset to 1). */
  target: MusicFilter;
}

/** One group's choices. Checking adds the value to the others, unchecking takes it out. */
function choicesOf<T extends string>(
  key: string,
  values: readonly T[],
  chosen: readonly T[] = [],
  labels: Record<T, string>,
  counts: Record<T, number>,
  targetOf: (next: T[]) => MusicFilter,
): Choice[] {
  return values.map((value) => ({
    key: `${key}-${value.toLowerCase()}`,
    label: labels[value],
    count: counts[value],
    checked: chosen.includes(value),
    target: targetOf(values.filter((other) => (other === value) !== chosen.includes(other))),
  }));
}

export function MusicFacetBar({
  lang,
  filter,
  counts,
  basePath,
  labels = DEFAULT_LABELS,
  locale = 'en',
  className,
}: MusicFacetBarProps) {
  const base = basePath ?? `/${lang}/music`;
  const number = new Intl.NumberFormat(locale);

  const groups: { key: string; name: string; choices: Choice[] }[] = [
    {
      key: 'format',
      name: labels.formatGroup,
      choices: choicesOf(
        'format',
        MUSIC_FORMATS,
        filter.formats ?? DEFAULT_FORMATS,
        {
          video: labels.formatVideo,
          shorts: labels.formatShorts,
          karaoke: labels.formatKaraoke,
        },
        counts.format,
        (formats) => ({ ...filter, formats }),
      ),
    },
    {
      key: 'type',
      name: labels.typeGroup,
      choices: choicesOf(
        'type',
        MUSIC_CATEGORIES,
        filter.types,
        { cover: labels.typeCover, original: labels.typeOriginal },
        counts.type,
        (types) => ({ ...filter, types }),
      ),
    },
    {
      key: 'mode',
      name: labels.modeGroup,
      choices: choicesOf(
        'mode',
        MUSIC_MODES,
        filter.modes,
        { solo: labels.modeSolo, collab: labels.modeCollab },
        counts.mode,
        (modes) => ({ ...filter, modes }),
      ),
    },
    {
      key: 'branch',
      name: labels.branchGroup,
      choices: choicesOf(
        'branch',
        BRANCHES,
        filter.branches,
        BRANCH_LABELS,
        counts.branch,
        (branches) => ({ ...filter, branches }),
      ),
    },
  ];

  // Everything but `q` and the first view's values.
  const isFiltered = musicHiddenFormParams(filter).length > 0;
  const all = groups.flatMap((group) => group.choices);
  // Nothing to choose from: the list right below says that it is empty (#529).
  if (!isFiltered && all.every((choice) => choice.count === 0)) return null;

  const shown = groups
    .map((group) => ({
      ...group,
      choices: group.choices.filter((choice) => choice.count > 0 || choice.checked),
    }))
    .filter((group) => group.choices.length > 0);
  const summary =
    all
      .filter((choice) => choice.checked)
      .map((choice) => choice.label)
      .join(locale === 'ja' ? '、' : ', ') || labels.nothingChosen;

  return (
    <nav aria-label={labels.filtersAria} className={className} data-testid="music-facet-bar">
      <details className="group peer lg:hidden" data-testid="facet-toggle">
        <summary className="flex cursor-pointer list-none items-center gap-3.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-4 [&::-webkit-details-marker]:hidden">
          <span className="inline-flex min-h-11 flex-none items-center gap-2.5 border border-accent px-4 text-sm">
            {labels.toggle}
            <Icon
              name="caret-down"
              className="transition-transform group-open:rotate-180 motion-reduce:transition-none"
            />
          </span>
          <span className="min-w-0 truncate text-muted text-sm" data-testid="facet-summary">
            {summary}
          </span>
        </summary>
      </details>
      <div className="hidden border-white/15 border-b pt-2.5 pb-2 peer-open:block lg:block lg:border-0 lg:p-0">
        <div className="lg:flex lg:flex-wrap lg:items-end lg:justify-between lg:gap-x-6">
          <div className="flex flex-col gap-1.5 lg:grid lg:grid-cols-[max-content_max-content] lg:gap-x-10 xl:gap-x-18">
            {shown.map((group) => (
              <div key={group.key}>
                {/* The list has the name too. */}
                <p aria-hidden="true" className="text-[13px] text-muted">
                  {group.name}
                </p>
                <ul className="flex flex-wrap gap-x-5" aria-label={group.name}>
                  {group.choices.map((choice) => (
                    <li key={choice.key}>
                      <FacetCheckbox
                        href={musicHrefAt(base, choice.target)}
                        choice={choice}
                        count={number.format(choice.count)}
                        checkedHint={labels.selectedHint}
                      />
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
          {isFiltered ? (
            <Link
              href={musicHrefAt(base, filter.q ? { q: filter.q } : {})}
              scroll={false}
              className="inline-flex min-h-11 items-center text-sm underline lg:ml-auto decoration-white/40 underline-offset-4 hover:text-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus"
              data-testid="facet-clear-all"
            >
              {labels.clearAll}
            </Link>
          ) : null}
        </div>
      </div>
    </nav>
  );
}

function FacetCheckbox({
  href,
  choice: { key, label, checked },
  count,
  checkedHint,
}: {
  href: string;
  choice: Choice;
  count: string;
  checkedHint: string;
}) {
  return (
    <Link
      href={href}
      // Several are often chosen in a row, so the page stays where it is.
      scroll={false}
      rel="nofollow"
      data-checked={checked || undefined}
      data-testid={`facet-${key}`}
      className="group/box inline-flex min-h-11 items-center gap-2 text-[15px] hover:text-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus"
    >
      <span
        aria-hidden="true"
        className={cn(
          'inline-flex size-4.5 flex-none items-center justify-center border-[1.5px] text-sm',
          checked
            ? 'border-accent bg-accent text-on-accent'
            : 'border-white/55 group-hover/box:border-accent',
        )}
      >
        {checked ? <Icon name="check" /> : null}
      </span>
      <span className={cn('whitespace-nowrap', checked && 'text-accent')}>{label}</span>{' '}
      <span className="text-[13px] text-muted tabular-nums">{count}</span>
      {checked ? <span className="sr-only"> {checkedHint}</span> : null}
    </Link>
  );
}

import Link from 'next/link';
import type { ReactNode } from 'react';

import { Icon } from '@/components/ui/Icon';
import { BRANCH_LABELS, BRANCHES } from '@/domain/types';
import type { MusicFacetCounts, MusicFilter } from '@/domain/video/music';
import { musicHiddenFormParams, musicHrefAt } from '@/domain/video/video-url';
import type { Locale } from '@/i18n/config';
import type { Dictionary } from '@/i18n/types';
import { cn } from '@/utils/cn';
import { fillTemplate } from '@/utils/template';

/**
 * The catalog's facet chips (issue #155) — a pure Server Component made of real
 * `<Link>`s, so every filter change is a plain URL navigation (zero client JS)
 * and the URL stays the single source of truth.
 *
 * Interaction rules:
 *   - Clicking a chip *toggles* its dimension: selecting replaces the value,
 *     selecting the active chip again removes it.
 *   - Every chip href is built by `musicCatalogHref` **without a page argument**
 *     — changing a facet always resets to page 1 (the page-reset rule).
 *   - A selected chip gets `aria-current="true"`, a check icon, and an sr-only
 *     hint — selection is never conveyed by color alone.
 *   - Counts come precomputed from `buildFacetCounts`: type/mode/branch chips
 *     show "(N)" result counts; the Shorts/karaoke inclusion toggles show the
 *     "+N" *delta* those normally-hidden slices would add.
 *   - A choice that would give no results is hidden, unless it is selected (so it
 *     can always be removed). With nothing to choose or clear, the whole bar is hidden.
 *   - "Clear all" appears whenever the URL filters the videos, even without a chip for
 *     it (`?branch=` on a talent's page). It drops every facet but keeps the search text
 *     (clearing the query belongs to the search box).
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
   * Root the chip hrefs point at. Defaults to the catalog (`/{lang}/music`);
   * the talent-music page (#157) passes its own path so facets stay scoped.
   */
  basePath?: string;
  /** Hide the branch group on single-talent pages, where it is noise (#157). */
  showBranch?: boolean;
  /** Locale-resolved strings. Defaults to English so the component stands alone. */
  labels?: MusicFacetBarLabels;
  /** Active locale — drives `Intl` number formatting of the counts. */
  locale?: Locale;
  className?: string;
}

export const DEFAULT_LABELS: MusicFacetBarLabels = {
  filtersAria: 'Music filters',
  typeGroup: 'Type',
  modeGroup: 'Format',
  branchGroup: 'Branch',
  extrasGroup: 'Usually hidden',
  typeCover: 'Covers',
  typeOriginal: 'Originals',
  modeSolo: 'Solo',
  modeCollab: 'Collab',
  shortsOnly: 'Shorts only',
  shortsInclude: 'Include Shorts +{count}',
  karaokeInclude: 'Include karaoke streams +{count}',
  withCount: '{label} {count}',
  bothInclude: 'Include karaoke Shorts +{count}',
  selectedHint: 'Selected — select again to remove',
  clearAll: 'Clear all filters',
};

interface ChipSpec {
  key: string;
  label: string;
  /** Results this choice gives; a choice with none is hidden unless selected. */
  count: number;
  selected: boolean;
  /** The filter state this chip navigates to (page implicitly reset to 1). */
  target: MusicFilter;
}

/**
 * One toggle chip — a plain `<Link>` whose selected state is conveyed by
 * `aria-current`, a check icon, and an sr-only hint (never color alone).
 * Exported for the song hub's controls (issue #156) so both surfaces share one
 * chip implementation.
 */
export function FacetChip({
  href,
  selected,
  selectedHint,
  testId,
  scroll,
  children,
}: {
  href: string;
  selected: boolean;
  selectedHint: string;
  testId: string;
  /** `false` keeps the scroll position, for chips far down a page. */
  scroll?: boolean;
  children: ReactNode;
}) {
  return (
    <Link
      href={href}
      scroll={scroll}
      aria-current={selected ? 'true' : undefined}
      data-testid={testId}
      className={cn(
        'inline-flex min-h-11 items-center gap-1.5 rounded-control px-4 text-sm tabular-nums transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2 motion-reduce:transition-none',
        selected ? 'bg-accent font-medium text-on-accent' : 'bg-inset text-ink hover:bg-line',
      )}
    >
      {selected && (
        <>
          <Icon name="check" />
          <span className="sr-only">{selectedHint}</span>
        </>
      )}
      {children}
    </Link>
  );
}

export function MusicFacetBar({
  lang,
  filter,
  counts,
  basePath,
  showBranch = true,
  labels = DEFAULT_LABELS,
  locale = 'en',
  className,
}: MusicFacetBarProps) {
  const base = basePath ?? `/${lang}/music`;
  const formatCount = (value: number) => new Intl.NumberFormat(locale).format(value);
  const withCount = (label: string, count: number) =>
    fillTemplate(labels.withCount, { label, count: formatCount(count) });

  const groups: { key: string; name: string; chips: ChipSpec[] }[] = [
    {
      key: 'type',
      name: labels.typeGroup,
      chips: [
        {
          key: 'type-cover',
          label: withCount(labels.typeCover, counts.type.cover),
          count: counts.type.cover,
          selected: filter.type === 'cover',
          target: { ...filter, type: filter.type === 'cover' ? undefined : 'cover' },
        },
        {
          key: 'type-original',
          label: withCount(labels.typeOriginal, counts.type.original),
          count: counts.type.original,
          selected: filter.type === 'original',
          target: { ...filter, type: filter.type === 'original' ? undefined : 'original' },
        },
      ],
    },
    {
      key: 'mode',
      name: labels.modeGroup,
      chips: [
        {
          key: 'mode-solo',
          label: withCount(labels.modeSolo, counts.mode.solo),
          count: counts.mode.solo,
          selected: filter.mode === 'solo',
          target: { ...filter, mode: filter.mode === 'solo' ? undefined : 'solo' },
        },
        {
          key: 'mode-collab',
          label: withCount(labels.modeCollab, counts.mode.collab),
          count: counts.mode.collab,
          selected: filter.mode === 'collab',
          target: { ...filter, mode: filter.mode === 'collab' ? undefined : 'collab' },
        },
      ],
    },
    // The branch group is hidden on single-talent pages (#157) where it is noise.
    ...(showBranch
      ? [
          {
            key: 'branch',
            name: labels.branchGroup,
            chips: BRANCHES.map((branch) => ({
              key: `branch-${branch.toLowerCase()}`,
              label: withCount(BRANCH_LABELS[branch], counts.branch[branch]),
              count: counts.branch[branch],
              selected: filter.branch === branch,
              target: { ...filter, branch: filter.branch === branch ? undefined : branch },
            })),
          },
        ]
      : []),
    {
      key: 'extras',
      name: labels.extrasGroup,
      chips: [
        {
          key: 'shorts-include',
          label: fillTemplate(labels.shortsInclude, {
            count: formatCount(counts.shortsAdditional),
          }),
          count: counts.shortsAdditional,
          selected: filter.shorts === 'include',
          target: { ...filter, shorts: filter.shorts === 'include' ? undefined : 'include' },
        },
        {
          key: 'shorts-only',
          label: withCount(labels.shortsOnly, counts.shortsOnly),
          count: counts.shortsOnly,
          selected: filter.shorts === 'only',
          target: { ...filter, shorts: filter.shorts === 'only' ? undefined : 'only' },
        },
        {
          key: 'karaoke',
          label: fillTemplate(labels.karaokeInclude, {
            count: formatCount(counts.karaokeAdditional),
          }),
          count: counts.karaokeAdditional,
          selected: filter.karaoke === true,
          target: { ...filter, karaoke: filter.karaoke ? undefined : true },
        },
        {
          // Only when neither choice above would reveal anything by itself.
          key: 'both',
          label: fillTemplate(labels.bothInclude, { count: formatCount(counts.bothAdditional) }),
          count:
            counts.shortsAdditional === 0 && counts.karaokeAdditional === 0
              ? counts.bothAdditional
              : 0,
          selected: false,
          target: { ...filter, shorts: 'include', karaoke: true },
        },
      ],
    },
  ];

  const shown = groups
    .map((group) => ({
      ...group,
      chips: group.chips.filter((chip) => chip.count > 0 || chip.selected),
    }))
    .filter((group) => group.chips.length > 0);
  // Everything but `q` and default values.
  const isFiltered = musicHiddenFormParams(filter).length > 0;
  if (shown.length === 0 && !isFiltered) return null;

  return (
    <nav aria-label={labels.filtersAria} className={className} data-testid="music-facet-bar">
      <div className="flex flex-wrap gap-x-6 gap-y-2">
        {shown.map((group) => (
          <ul key={group.key} className="flex flex-wrap items-center gap-2" aria-label={group.name}>
            {group.chips.map((chip) => (
              <li key={chip.key}>
                <FacetChip
                  href={musicHrefAt(base, chip.target)}
                  selected={chip.selected}
                  selectedHint={labels.selectedHint}
                  testId={`facet-${chip.key}`}
                >
                  {chip.label}
                </FacetChip>
              </li>
            ))}
          </ul>
        ))}
        {isFiltered ? (
          <Link
            href={musicHrefAt(base, filter.q ? { q: filter.q } : {})}
            className="inline-flex min-h-11 items-center px-2 text-sm underline decoration-white/40 underline-offset-4 hover:text-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus"
            data-testid="facet-clear-all"
          >
            {labels.clearAll}
          </Link>
        ) : null}
      </div>
    </nav>
  );
}

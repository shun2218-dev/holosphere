import Link from 'next/link';
import type { ReactNode } from 'react';

import { Icon } from '@/components/ui/Icon';
import { BRANCH_LABELS, BRANCHES } from '@/domain/types';
import type { MusicFacetCounts, MusicFilter } from '@/domain/video/music';
import { musicHrefAt } from '@/domain/video/video-url';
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
 *   - "Clear all" is always rendered; it drops every facet but keeps the search
 *     text (clearing the query belongs to the search box).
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
  shortsInclude: 'Include Shorts (+{count})',
  karaokeInclude: 'Include karaoke lives (+{count})',
  withCount: '{label} ({count})',
  selectedHint: 'Selected — select again to remove',
  clearAll: 'Clear all filters',
};

interface ChipSpec {
  key: string;
  label: string;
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
  children,
}: {
  href: string;
  selected: boolean;
  selectedHint: string;
  testId: string;
  children: ReactNode;
}) {
  return (
    <Link
      href={href}
      aria-current={selected ? 'true' : undefined}
      data-testid={testId}
      className={cn(
        'inline-flex items-center gap-1 rounded-full border px-3 py-1 text-sm transition motion-reduce:transition-none',
        selected
          ? 'border-fuchsia-400/60 bg-fuchsia-400/15 font-medium text-fuchsia-300'
          : 'border-white/10 bg-white/5 text-white/60 hover:border-white/25 hover:text-white',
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
          selected: filter.type === 'cover',
          target: { ...filter, type: filter.type === 'cover' ? undefined : 'cover' },
        },
        {
          key: 'type-original',
          label: withCount(labels.typeOriginal, counts.type.original),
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
          selected: filter.mode === 'solo',
          target: { ...filter, mode: filter.mode === 'solo' ? undefined : 'solo' },
        },
        {
          key: 'mode-collab',
          label: withCount(labels.modeCollab, counts.mode.collab),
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
          selected: filter.shorts === 'include',
          target: { ...filter, shorts: filter.shorts === 'include' ? undefined : 'include' },
        },
        {
          key: 'shorts-only',
          label: withCount(labels.shortsOnly, counts.shortsOnly),
          selected: filter.shorts === 'only',
          target: { ...filter, shorts: filter.shorts === 'only' ? undefined : 'only' },
        },
        {
          key: 'karaoke',
          label: fillTemplate(labels.karaokeInclude, {
            count: formatCount(counts.karaokeAdditional),
          }),
          selected: filter.karaoke === true,
          target: { ...filter, karaoke: filter.karaoke ? undefined : true },
        },
      ],
    },
  ];

  return (
    <nav aria-label={labels.filtersAria} className={className} data-testid="music-facet-bar">
      <div className="flex flex-col gap-2">
        {groups.map((group) => (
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
            {/* "Clear all" lives on the last row, always visible. */}
            {group.key === 'extras' && (
              <li>
                <Link
                  href={musicHrefAt(base, filter.q ? { q: filter.q } : {})}
                  className="inline-flex items-center rounded-full px-3 py-1 text-sm text-white/45 underline-offset-2 transition hover:text-white hover:underline motion-reduce:transition-none"
                  data-testid="facet-clear-all"
                >
                  {labels.clearAll}
                </Link>
              </li>
            )}
          </ul>
        ))}
      </div>
    </nav>
  );
}

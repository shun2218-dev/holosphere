import Link from 'next/link';

import { FacetChip } from '@/components/MusicFacetBar/MusicFacetBar';
import type { SongHubView } from '@/domain/music-url';
import { songHubHref } from '@/domain/music-url';
import type { Locale } from '@/i18n/config';
import type { Dictionary } from '@/i18n/types';
import { cn } from '@/utils/cn';
import { fillTemplate } from '@/utils/template';

/**
 * The song hub's view controls (epic #153, issue #156) — a pure Server
 * Component of plain `<Link>`s; the URL (`?sort= ?shorts= ?karaoke=`) is the
 * single source of truth, exactly like the catalog's facet bar.
 *
 *   - **The sort state is always spelled out** in a status sentence right under
 *     the heading, and the "back to upload order" link is permanently visible
 *     while the views sort is active — chronology is one click away, always.
 *   - **Views is a lens, not a leaderboard** (no-shaming): the status copy says
 *     so, and nothing here (or in the lineage it controls) renders ranks.
 *   - The Shorts/karaoke toggles share the catalog's parameters and its
 *     "+N delta" chip labels; clicking a selected chip removes it.
 */
export type SongHubControlsLabels = Dictionary['music']['songHub']['controls'];

/** Extra-slice deltas for the toggle labels, computed over this song's covers. */
export interface SongHubToggleCounts {
  /** How many more covers appear when Shorts are mixed in. */
  shortsAdditional: number;
  /** How many covers the Shorts-only view holds. */
  shortsOnly: number;
  /** How many more covers appear when karaoke lives are included. */
  karaokeAdditional: number;
}

export interface SongHubControlsProps {
  /** Locale segment for hrefs. */
  lang: string;
  /** Canonical song key of the hub the controls belong to. */
  songKey: string;
  /** Current URL state. */
  view: SongHubView;
  /** Precomputed toggle deltas for the current state. */
  counts: SongHubToggleCounts;
  /** Locale-resolved strings. Defaults to English so the component stands alone. */
  labels?: SongHubControlsLabels;
  /** Active locale — drives `Intl` number formatting of the counts. */
  locale?: Locale;
  className?: string;
}

export const DEFAULT_LABELS: SongHubControlsLabels = {
  sortAria: 'Lineage order',
  sortChrono: 'Upload order',
  sortViews: 'By views',
  statusChrono: 'Shown in upload order — the story as it was sung.',
  statusViews: 'Shown by views — one lens on the song, not a ranking.',
  backToChrono: 'Back to upload order',
  includeShorts: 'Include Shorts (+{count})',
  shortsOnly: 'Shorts only ({count})',
  includeKaraoke: 'Include karaoke lives (+{count})',
  selectedHint: 'Selected — select again to remove',
};

export function SongHubControls({
  lang,
  songKey,
  view,
  counts,
  labels = DEFAULT_LABELS,
  locale = 'en',
  className,
}: SongHubControlsProps) {
  const formatCount = (value: number) => new Intl.NumberFormat(locale).format(value);
  const href = (patch: Partial<SongHubView>) => songHubHref(lang, songKey, { ...view, ...patch });

  return (
    <nav
      aria-label={labels.sortAria}
      className={cn('flex flex-col gap-2', className)}
      data-testid="song-hub-controls"
    >
      {/* The sort state, spelled out — with the permanent way back to chronology. */}
      <p className="text-sm text-white/60" data-testid="song-hub-sort-status">
        {view.sort === 'views' ? labels.statusViews : labels.statusChrono}
        {view.sort === 'views' && (
          <>
            {' '}
            <Link
              href={href({ sort: 'chrono' })}
              className="font-medium text-fuchsia-300 underline-offset-2 hover:text-fuchsia-200 hover:underline"
              data-testid="song-hub-back-to-chrono"
            >
              {labels.backToChrono}
            </Link>
          </>
        )}
      </p>

      <ul className="flex flex-wrap items-center gap-2">
        <li>
          <FacetChip
            href={href({ sort: 'chrono' })}
            selected={view.sort === 'chrono'}
            selectedHint={labels.selectedHint}
            testId="song-hub-sort-chrono"
          >
            {labels.sortChrono}
          </FacetChip>
        </li>
        <li>
          <FacetChip
            href={href({ sort: 'views' })}
            selected={view.sort === 'views'}
            selectedHint={labels.selectedHint}
            testId="song-hub-sort-views"
          >
            {labels.sortViews}
          </FacetChip>
        </li>
        <li aria-hidden="true" className="mx-1 h-4 w-px bg-white/15" />
        <li>
          <FacetChip
            href={href({ shorts: view.shorts === 'include' ? undefined : 'include' })}
            selected={view.shorts === 'include'}
            selectedHint={labels.selectedHint}
            testId="song-hub-shorts-include"
          >
            {fillTemplate(labels.includeShorts, { count: formatCount(counts.shortsAdditional) })}
          </FacetChip>
        </li>
        <li>
          <FacetChip
            href={href({ shorts: view.shorts === 'only' ? undefined : 'only' })}
            selected={view.shorts === 'only'}
            selectedHint={labels.selectedHint}
            testId="song-hub-shorts-only"
          >
            {fillTemplate(labels.shortsOnly, { count: formatCount(counts.shortsOnly) })}
          </FacetChip>
        </li>
        <li>
          <FacetChip
            href={href({ karaoke: view.karaoke ? undefined : true })}
            selected={view.karaoke === true}
            selectedHint={labels.selectedHint}
            testId="song-hub-karaoke"
          >
            {fillTemplate(labels.includeKaraoke, { count: formatCount(counts.karaokeAdditional) })}
          </FacetChip>
        </li>
      </ul>
    </nav>
  );
}

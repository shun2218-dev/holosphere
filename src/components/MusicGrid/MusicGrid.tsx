import Link from 'next/link';

import type { AnniversaryLabels } from '@/components/AnniversaryBadges/AnniversaryBadges';
import {
  VideoCard,
  type VideoCardData,
  type VideoCardLabels,
} from '@/components/VideoCard/VideoCard';
import type { Locale } from '@/i18n/config';
import type { Dictionary } from '@/i18n/types';
import { cn } from '@/utils/cn';

/**
 * The catalog's responsive card grid (issue #155) — a pure Server Component.
 * Rows on phones, three columns from `md`.
 *
 * The empty state is *encouraging*, never a dead end (no-shaming principle): a
 * short invitation plus shortcut chips (prebuilt by the page — e.g. "include
 * Shorts", "show the whole catalog") that widen the view with one tap.
 *
 * The first {@link MusicGridProps.preloadCount} thumbnails are marked for
 * preload (they are the likely LCP candidates above the fold); everything below
 * lazy-loads.
 */
export type MusicGridLabels = Dictionary['music']['grid'];

/** One empty-state shortcut chip, href prebuilt by the page via `musicCatalogHref`. */
export interface MusicGridShortcut {
  label: string;
  href: string;
}

export interface MusicGridProps {
  videos: VideoCardData[];
  /** Active locale — forwarded to each card for hrefs + `Intl` formatting. */
  locale?: Locale;
  /** Locale-resolved strings. Defaults to English so the component stands alone. */
  labels?: MusicGridLabels;
  /** Card strings, forwarded to every `VideoCard`. */
  cardLabels?: VideoCardLabels;
  /** Anniversary/milestone badge strings, forwarded to every `VideoCard` (issue #175). */
  anniversaryLabels?: AnniversaryLabels;
  /** Shortcut chips shown in the empty state. */
  emptyShortcuts?: MusicGridShortcut[];
  /** How many leading thumbnails get preload/eager loading. */
  preloadCount?: number;
  className?: string;
}

export const DEFAULT_LABELS: MusicGridLabels = {
  emptyTitle: 'No songs match this view — yet.',
  emptyBody: 'Every filter tells a different story. Try widening the view:',
  resetAll: 'Show the whole catalog',
  includeShorts: 'Include Shorts',
  includeKaraoke: 'Include karaoke lives',
  clearSearch: 'Clear the search',
};

/** Above-the-fold thumbnail budget: the first row on every breakpoint (1 or 3 columns). */
const DEFAULT_PRELOAD_COUNT = 3;

export function MusicGrid({
  videos,
  locale = 'en',
  labels = DEFAULT_LABELS,
  cardLabels,
  anniversaryLabels,
  emptyShortcuts = [],
  preloadCount = DEFAULT_PRELOAD_COUNT,
  className,
}: MusicGridProps) {
  if (videos.length === 0) {
    return (
      <div className={cn('py-10', className)} data-testid="music-grid-empty">
        <p className="font-light text-2xl">{labels.emptyTitle}</p>
        {emptyShortcuts.length > 0 && (
          <>
            <p className="mt-1 text-sm text-muted">{labels.emptyBody}</p>
            <ul className="mt-4 flex flex-wrap gap-2">
              {emptyShortcuts.map((shortcut) => (
                <li key={shortcut.href}>
                  <Link
                    href={shortcut.href}
                    className="inline-flex min-h-11 items-center rounded-control bg-inset px-4 text-sm transition-colors hover:text-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus motion-reduce:transition-none"
                    data-testid="music-grid-shortcut"
                  >
                    {shortcut.label}
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    );
  }

  return (
    <ul
      className={cn('grid gap-5 md:grid-cols-3 md:gap-x-5 md:gap-y-8', className)}
      data-testid="music-grid"
    >
      {videos.map((video, index) => (
        <li key={video.id} className="flex">
          <VideoCard
            video={video}
            locale={locale}
            labels={cardLabels}
            anniversaryLabels={anniversaryLabels}
            priority={index < preloadCount}
            className="w-full"
          />
        </li>
      ))}
    </ul>
  );
}

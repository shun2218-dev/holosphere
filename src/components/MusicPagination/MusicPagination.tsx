import Link from 'next/link';
import type { MusicFilter } from '@/domain/video/music';
import { musicHrefAt, paginationItems } from '@/domain/video/video-url';
import type { Locale } from '@/i18n/config';
import type { Dictionary } from '@/i18n/types';
import { cn } from '@/utils/cn';
import { fillTemplate } from '@/utils/template';

/**
 * The catalog pager (issue #155) — a pure Server Component of real links, so
 * paging is plain URL navigation. Hidden entirely when there is only one page.
 *
 * - Hrefs carry the *current filter* plus the explicit target page (page 1
 *   serializes bare — `musicCatalogHref` owns that rule).
 * - The number window comes from the pure `paginationItems` helper (unit
 *   tested): first/last/±1 around the current page with ellipsis gaps.
 * - The current page is a non-link with `aria-current="page"`; ends render
 *   disabled text instead of dead links.
 * - A status line ("Page 2 of 14 · 322 songs") states the whole-result count —
 *   a catalog fact, not a talent comparison.
 */
export type MusicPaginationLabels = Dictionary['music']['pagination'];

export interface MusicPaginationProps {
  /** Locale segment for hrefs. */
  lang: string;
  /** Current URL state, preserved verbatim on every page link. */
  filter: MusicFilter;
  /**
   * Root the page hrefs point at. Defaults to the catalog (`/{lang}/music`);
   * the talent-music page (#157) passes its own path.
   */
  basePath?: string;
  /** Current (already clamped) 1-based page. */
  page: number;
  totalPages: number;
  /** Whole filtered-result count, for the status line. */
  totalCount: number;
  /** Locale-resolved strings. Defaults to English so the component stands alone. */
  labels?: MusicPaginationLabels;
  /** Active locale — drives `Intl` number formatting. */
  locale?: Locale;
  className?: string;
}

export const DEFAULT_LABELS: MusicPaginationLabels = {
  aria: 'Catalog pages',
  previous: 'Previous',
  next: 'Next',
  pageAria: 'Page {page}',
  status: 'Page {page} of {total} · {count} songs',
};

const CHIP_BASE =
  'inline-flex min-w-8 items-center justify-center rounded-full px-3 py-1 text-sm tabular-nums transition motion-reduce:transition-none';

export function MusicPagination({
  lang,
  basePath,
  filter,
  page,
  totalPages,
  totalCount,
  labels = DEFAULT_LABELS,
  locale = 'en',
  className,
}: MusicPaginationProps) {
  const base = basePath ?? `/${lang}/music`;
  if (totalPages <= 1) return null;

  const format = (value: number) => new Intl.NumberFormat(locale).format(value);
  const items = paginationItems(page, totalPages);

  return (
    <nav aria-label={labels.aria} className={className} data-testid="music-pagination">
      <ul className="flex flex-wrap items-center justify-center gap-1.5">
        <li>
          {page > 1 ? (
            <Link
              href={musicHrefAt(base, filter, page - 1)}
              className={cn(CHIP_BASE, 'text-white/60 hover:bg-white/10 hover:text-white')}
              data-testid="pagination-previous"
            >
              {labels.previous}
            </Link>
          ) : (
            <span aria-disabled="true" className={cn(CHIP_BASE, 'text-white/25')}>
              {labels.previous}
            </span>
          )}
        </li>

        {items.map((item, index) =>
          item === 'ellipsis' ? (
            // biome-ignore lint/suspicious/noArrayIndexKey: at most two structural ellipsis slots; position is their identity.
            <li key={`ellipsis-${index}`} aria-hidden="true">
              <span className={cn(CHIP_BASE, 'text-white/25')}>…</span>
            </li>
          ) : (
            <li key={item}>
              {item === page ? (
                // The current page is plain text, not a link. `aria-label` isn't
                // valid on a generic span (biome a11y), so the number stands as
                // content — `aria-current` + the labelled <nav> give the context,
                // and the status line below restates "Page X of Y" in words.
                <span
                  aria-current="page"
                  className={cn(
                    CHIP_BASE,
                    'bg-fuchsia-400/15 font-semibold text-fuchsia-300 ring-1 ring-fuchsia-400/60',
                  )}
                  data-testid={`pagination-page-${item}`}
                >
                  {format(item)}
                </span>
              ) : (
                <Link
                  href={musicHrefAt(base, filter, item)}
                  aria-label={fillTemplate(labels.pageAria, { page: item })}
                  className={cn(CHIP_BASE, 'text-white/60 hover:bg-white/10 hover:text-white')}
                  data-testid={`pagination-page-${item}`}
                >
                  {format(item)}
                </Link>
              )}
            </li>
          ),
        )}

        <li>
          {page < totalPages ? (
            <Link
              href={musicHrefAt(base, filter, page + 1)}
              className={cn(CHIP_BASE, 'text-white/60 hover:bg-white/10 hover:text-white')}
              data-testid="pagination-next"
            >
              {labels.next}
            </Link>
          ) : (
            <span aria-disabled="true" className={cn(CHIP_BASE, 'text-white/25')}>
              {labels.next}
            </span>
          )}
        </li>
      </ul>

      <p className="mt-2 text-center text-xs text-white/40" data-testid="pagination-status">
        {fillTemplate(labels.status, {
          page: format(page),
          total: format(totalPages),
          count: format(totalCount),
        })}
      </p>
    </nav>
  );
}

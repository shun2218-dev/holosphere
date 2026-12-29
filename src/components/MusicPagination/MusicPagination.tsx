import Link from 'next/link';
import { Icon } from '@/components/ui/Icon';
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
 * - The current page is a non-link with `aria-current="page"`; at the ends, a
 *   dim icon replaces the previous / next link.
 * - The status line says only "Page 2 of 14". The result count is already above
 *   the list (#630).
 */
export type MusicPaginationLabels = Dictionary['music']['pagination'];

export interface MusicPaginationProps {
  /** Locale segment for hrefs. */
  lang: string;
  /** Current URL state, preserved verbatim on every page link. */
  filter: MusicFilter;
  /**
   * Root the page hrefs point at. Defaults to the catalog (`/{lang}/music`).
   */
  basePath?: string;
  /** Current (already clamped) 1-based page. */
  page: number;
  totalPages: number;
  /** Locale-resolved strings. Defaults to English so the component stands alone. */
  labels?: MusicPaginationLabels;
  /** Active locale — drives `Intl` number formatting. */
  locale?: Locale;
  className?: string;
}

export const DEFAULT_LABELS: MusicPaginationLabels = {
  aria: 'Catalog pages',
  previous: 'Previous page',
  next: 'Next page',
  pageAria: 'Page {page}',
  status: 'Page {page} of {total}',
};

const FOCUS =
  'focus-visible:relative focus-visible:z-10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus';

// Tight on phones, so that page 50 of 100 stays on one row, even at 320px (#630).
const NUMBER =
  'inline-flex min-w-6 items-center justify-center px-1 py-1 text-sm tabular-nums transition min-[360px]:px-2 md:min-w-8 md:px-3 motion-reduce:transition-none';

const STEP = 'grid size-11 place-items-center';

/** Previous or next: a link, or a dim icon with a hidden name when there is no such page. */
function Step({
  direction,
  href,
  label,
}: {
  direction: 'previous' | 'next';
  href: string | null;
  label: string;
}) {
  const icon = <Icon name={direction === 'previous' ? 'caret-left' : 'caret-right'} size="md" />;
  if (href === null) {
    return (
      <span
        aria-disabled="true"
        className={cn(STEP, 'text-muted/60')}
        data-testid={`pagination-${direction}-disabled`}
      >
        {icon}
        {/* `aria-label` isn't valid on a plain span. */}
        <span className="sr-only">{label}</span>
      </span>
    );
  }
  return (
    <Link
      href={href}
      aria-label={label}
      title={label}
      className={cn(
        STEP,
        FOCUS,
        'text-ink transition-[color] hover:text-accent motion-reduce:transition-none',
      )}
      data-testid={`pagination-${direction}`}
    >
      {icon}
    </Link>
  );
}

export function MusicPagination({
  lang,
  basePath,
  filter,
  page,
  totalPages,
  labels = DEFAULT_LABELS,
  locale = 'en',
  className,
}: MusicPaginationProps) {
  const base = basePath ?? `/${lang}/music`;
  // One page: nowhere to go, so nothing, on purpose (#529).
  if (totalPages <= 1) return null;

  const format = (value: number) => new Intl.NumberFormat(locale).format(value);
  const items = paginationItems(page, totalPages);

  return (
    <nav aria-label={labels.aria} className={className} data-testid="music-pagination">
      <ul className="flex flex-wrap items-center justify-center md:gap-1.5">
        <li>
          <Step
            direction="previous"
            href={page > 1 ? musicHrefAt(base, filter, page - 1) : null}
            label={labels.previous}
          />
        </li>

        {items.map((item, index) =>
          item === 'ellipsis' ? (
            // biome-ignore lint/suspicious/noArrayIndexKey: at most two structural ellipsis slots; position is their identity.
            <li key={`ellipsis-${index}`} aria-hidden="true">
              <span className="inline-flex min-h-11 w-3.5 items-center justify-center text-muted text-sm md:w-9">
                …
              </span>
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
                  className={cn(NUMBER, 'bg-accent font-medium text-on-accent')}
                  data-testid={`pagination-page-${item}`}
                >
                  {format(item)}
                </span>
              ) : (
                <Link
                  href={musicHrefAt(base, filter, item)}
                  aria-label={fillTemplate(labels.pageAria, { page: item })}
                  // 44px to tap, while the fill stays as low as the current page's.
                  className={cn(FOCUS, 'group flex min-h-11 items-center text-ink')}
                  data-testid={`pagination-page-${item}`}
                >
                  <span className={cn(NUMBER, 'group-hover:bg-inset')}>{format(item)}</span>
                </Link>
              )}
            </li>
          ),
        )}

        <li>
          <Step
            direction="next"
            href={page < totalPages ? musicHrefAt(base, filter, page + 1) : null}
            label={labels.next}
          />
        </li>
      </ul>

      <p className="mt-2 text-center text-xs text-muted" data-testid="pagination-status">
        {fillTemplate(labels.status, {
          page: format(page),
          total: format(totalPages),
        })}
      </p>
    </nav>
  );
}

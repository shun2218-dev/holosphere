import Link from 'next/link';

import { Icon } from '@/components/ui/Icon';
import type { Crumb } from '@/seo/json-ld';
import { cn } from '@/utils/cn';

export interface BreadcrumbProps {
  /** From home down to this page itself, as `pageTrail` builds it. */
  crumbs: readonly Crumb[];
  /** What a screen reader calls the landmark, in the page's language. */
  navLabel: string;
  className?: string;
}

/**
 * Where the page sits, from home down to itself (#701): every step above it is a link. It is
 * the first thing under the nav on every page below a list, 20px high (36px from `md`), so it
 * is at one place on all of them.
 *
 * It stays on one line. The page's own name is cut first, down to 3em, because the title
 * repeats it; then a parent's name. Home and the list under it are never cut.
 */
export function Breadcrumb({ crumbs, navLabel, className }: BreadcrumbProps) {
  const last = crumbs.length - 1;
  return (
    <nav aria-label={navLabel} data-testid="breadcrumb" className={cn('min-w-0', className)}>
      <ol className="flex h-5 items-center whitespace-nowrap text-sm leading-5 md:h-9">
        {crumbs.map(({ name, path }, index) => (
          <li
            key={path}
            className={cn(
              'flex items-center',
              index === last
                ? // 3em of name, after the separator.
                  'min-w-[calc(3em+26px)] shrink-[9999] md:min-w-[calc(3em+30px)]'
                : index < 2
                  ? 'shrink-0'
                  : 'min-w-0',
            )}
          >
            {index > 0 ? (
              <Icon name="caret-right" className="mx-2 text-[10px] text-muted md:mx-2.5" />
            ) : null}
            {index === last ? (
              <span aria-current="page" className="truncate text-muted">
                {name}
              </span>
            ) : (
              <Link
                href={path}
                // `focus-box` makes it 44px each way, and the margin keeps the layout. The nav
                // covers its top 12px (4px from `md`), so `::after` adds as much below it.
                className="focus-box -my-3 flex min-w-0 text-ink after:absolute after:inset-x-0 after:top-full after:h-3 hover:text-accent"
              >
                <span className="truncate underline decoration-1 decoration-white/40 underline-offset-4">
                  {name}
                </span>
              </Link>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}

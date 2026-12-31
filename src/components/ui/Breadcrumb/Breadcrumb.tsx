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
              index === last ? 'min-w-[4.5em] shrink-[9999]' : index < 2 ? 'shrink-0' : 'min-w-0',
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
                // `focus-box` makes it 44px each way to tap. The margin keeps the layout.
                className="focus-box -my-3 flex min-w-0 text-ink hover:text-accent"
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

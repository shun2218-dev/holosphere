import Link from 'next/link';

import { Icon } from '@/components/ui/Icon';
import { cn } from '@/utils/cn';

export interface BreadcrumbProps {
  /** Path to the parent view. */
  href: string;
  /** Localized label naming the parent ("Back to talents"). */
  label: string;
  /** What a screen reader calls the landmark, in the page's language. */
  navLabel: string;
  /** Page-specific test id, e.g. `back-to-talents`. */
  testId?: string;
  className?: string;
}

/**
 * The link from a single view back to the collection it belongs to.
 *
 * Three pages had grown their own copy — same intent, three different classes,
 * three different markups (one not even wrapped in a `<nav>`), so "back" looked
 * like a different affordance depending on where you were. The object model
 * asks for the opposite: every single view names its parent collection the same
 * way (`docs/OOUI_MODEL.md` §4, rule 3).
 *
 * Deliberately one level. Every single view in HoloSphere has exactly one
 * parent collection, and a chain of one is not a chain — the arrow reads as
 * "back", which is what a visitor arriving from a list wants.
 */
export function Breadcrumb({ href, label, navLabel, testId, className }: BreadcrumbProps) {
  return (
    <nav aria-label={navLabel} className={className}>
      <Link
        href={href}
        data-testid={testId}
        className={cn(
          // The padding makes it 44px high to tap, and the margin keeps the layout.
          // 'relative' keeps what follows from covering its lower edge.
          'relative -my-3 inline-flex min-h-11 items-center gap-1 py-3 text-sm text-muted transition',
          'hover:text-white motion-reduce:transition-none',
        )}
      >
        <Icon name="arrow-left" />
        {label}
      </Link>
    </nav>
  );
}

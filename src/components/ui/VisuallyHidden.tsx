import type { ElementType, HTMLAttributes } from 'react';

import { cn } from '@/utils/cn';

export interface VisuallyHiddenProps extends HTMLAttributes<HTMLElement> {
  /** Rendered element — a block `'div'` by default. */
  as?: ElementType;
  /** Allow `data-*` passthrough (e.g. `data-testid`). */
  [dataAttribute: `data-${string}`]: string | number | boolean | undefined;
}

/**
 * Hides content visually while keeping it in the accessibility tree (the
 * canonical `sr-only` clip pattern). Use it to wrap the off-screen data tables
 * that back each chart, the skip links, etc.
 *
 * Why a wrapper and not `<table className="sr-only">` directly: Tailwind's
 * `sr-only` collapses an element to a clipped 1px box, but a `<table>` uses
 * `display: table`, whose auto-layout treats `width: 1px` as a *minimum* and
 * grows to fit its content — and the `white-space: nowrap` in `sr-only` forces
 * it to its full intrinsic width. Being `position: absolute`, that wide box then
 * escapes and inflates the document's `scrollWidth`, causing horizontal page
 * scroll on narrow (SP) viewports. A `<div>` honors `width: 1px` and its
 * `overflow: hidden` clips the inner table, so the box never escapes. Wrap any
 * intrinsically-wide, auto-sized element (tables especially) in this instead of
 * applying `sr-only` to it directly.
 */
export function VisuallyHidden({
  as: Tag = 'div',
  className,
  children,
  ...rest
}: VisuallyHiddenProps) {
  return (
    <Tag className={cn('sr-only', className)} {...rest}>
      {children}
    </Tag>
  );
}

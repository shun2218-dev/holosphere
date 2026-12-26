import type { ElementType, HTMLAttributes } from 'react';

import { cn } from '@/utils/cn';

export interface CardProps extends HTMLAttributes<HTMLElement> {
  /** Rendered element — `'div'` (default), `'article'`, `'section'`, … */
  as?: ElementType;
  /** Allow `data-*` passthrough (e.g. `data-testid`). */
  [dataAttribute: `data-${string}`]: string | number | boolean | undefined;
}

/**
 * The shared rounded, faint-bordered surface used for every card in the app.
 * Standardizes `rounded-2xl border border-line bg-surface` in one place
 * so it no longer has to be retyped (and drift) across pages.
 */
export function Card({ as: Tag = 'div', className, children, ...rest }: CardProps) {
  return (
    <Tag className={cn('rounded-2xl border border-line bg-surface p-6', className)} {...rest}>
      {children}
    </Tag>
  );
}

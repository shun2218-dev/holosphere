import type { ElementType, HTMLAttributes } from 'react';

import { cn } from '@/utils/cn';

const CARD_PADDING = {
  /** Spacious dashboard card: 16 → 24 → 32px. */
  lg: 'p-4 sm:p-6 lg:p-8',
  /** Tighter card: 16 → 24px. */
  md: 'p-4 sm:p-6',
  /** Flat, non-responsive 24px (stat tiles, talent cards). */
  sm: 'p-6',
} as const;

export type CardPadding = keyof typeof CARD_PADDING;

export interface CardProps extends HTMLAttributes<HTMLElement> {
  /** Rendered element — `'div'` (default), `'article'`, `'section'`, … */
  as?: ElementType;
  /** Padding scale; defaults to the spacious dashboard card. */
  padding?: CardPadding;
  /** Allow `data-*` passthrough (e.g. `data-testid`). */
  [dataAttribute: `data-${string}`]: string | number | boolean | undefined;
}

/**
 * The shared rounded, faint-bordered surface used for every card in the app.
 * Standardizes `rounded-2xl border border-white/10 bg-white/[0.03]` in one place
 * so it no longer has to be retyped (and drift) across pages.
 */
export function Card({ as: Tag = 'div', padding = 'lg', className, children, ...rest }: CardProps) {
  return (
    <Tag
      className={cn(
        'rounded-2xl border border-white/10 bg-white/[0.03]',
        CARD_PADDING[padding],
        className,
      )}
      {...rest}
    >
      {children}
    </Tag>
  );
}

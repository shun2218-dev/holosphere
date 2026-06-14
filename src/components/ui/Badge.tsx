import type { HTMLAttributes } from 'react';

import { cn } from '@/utils/cn';

const BADGE_SIZE = {
  /** Compact label (branch tag): 12px text. */
  sm: 'px-2 py-0.5 text-xs font-medium',
  /** Default pill (game tags): 14px text. */
  md: 'px-3 py-1 text-sm',
} as const;

export type BadgeSize = keyof typeof BADGE_SIZE;

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  size?: BadgeSize;
}

/**
 * A static, rounded `bg-white/10` pill for short labels (branch names, game
 * tags). Not interactive — the nav/language pills are their own components with
 * active states.
 */
export function Badge({ size = 'md', className, children, ...rest }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full bg-white/10 text-white/80',
        BADGE_SIZE[size],
        className,
      )}
      {...rest}
    >
      {children}
    </span>
  );
}

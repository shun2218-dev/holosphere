import type { HTMLAttributes } from 'react';

import { cn } from '@/utils/cn';

const BADGE_SIZE = {
  /** Compact label (branch tag): 12px text. */
  sm: 'px-2 py-0.5 text-xs font-medium',
  /** Default pill (game tags): 14px text. */
  md: 'px-3 py-1 text-sm',
} as const;

/** Exactly one is used: `cn` can't settle two text or background colours. */
const BADGE_TONE = {
  muted: 'bg-inset text-muted',
  ink: 'bg-inset text-ink',
  accent: 'bg-accent/15 text-ink',
  amber: 'bg-amber-300/15 text-amber-200',
  emerald: 'bg-emerald-300/15 text-emerald-200',
  rose: 'bg-rose-300/15 text-rose-200',
} as const;

export type BadgeTone = keyof typeof BADGE_TONE;
export type BadgeSize = keyof typeof BADGE_SIZE;

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  size?: BadgeSize;
  /** The text and background colours. Don't set either through `className`. */
  tone?: BadgeTone;
}

/**
 * A static, squared-off label for short labels (branch names, game
 * tags). Not interactive — the nav/language pills are their own components with
 * active states.
 */
export function Badge({ size = 'md', tone = 'muted', className, children, ...rest }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-control',
        BADGE_TONE[tone],
        BADGE_SIZE[size],
        className,
      )}
      {...rest}
    >
      {children}
    </span>
  );
}

import type { HTMLAttributes } from 'react';

import { cn } from '@/utils/cn';

/** Exactly one is used: `cn` can't settle two text or background colours. */
const BADGE_TONE = {
  amber: 'bg-amber-300/15 text-amber-200',
  rose: 'bg-rose-300/15 text-rose-200',
  /** What is on today, in the page's accent: 「本日開催」 (#660). */
  accent: 'bg-accent text-on-accent',
  /** A plain fact, in the page's own ink: 「ゲスト」 (#505). */
  plain: 'bg-inset text-ink',
} as const;

export type BadgeTone = keyof typeof BADGE_TONE;

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  /** The text and background colours. Don't set either through `className`. */
  tone: BadgeTone;
}

/** A small label that isn't interactive: a video's anniversary or its views, or a guest at a live. */
export function Badge({ tone, className, children, ...rest }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-label px-2 py-0.5 font-medium text-xs',
        BADGE_TONE[tone],
        className,
      )}
      {...rest}
    >
      {children}
    </span>
  );
}

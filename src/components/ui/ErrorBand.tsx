import type { ReactNode } from 'react';

import { Icon } from '@/components/ui/Icon';
import { cn } from '@/utils/cn';

const SIZE = {
  /** Above a button. */
  md: { band: 'gap-2.5 px-4 py-3 text-[15px]', icon: 'mt-px' },
  /** Under a row. */
  sm: { band: 'gap-2 px-3 py-2 text-[13px]', icon: 'mt-0.5' },
} as const;

export interface ErrorBandProps {
  /** What failed, in one sentence. What to do next is the button's label. */
  children: ReactNode;
  size?: keyof typeof SIZE;
  /** Trying again: it stays, so nothing jumps, and dims after 0.1s. */
  busy?: boolean;
  className?: string;
}

/**
 * Something failed (#528): a red line on the left, a light red band, the warning icon
 * and white text. The shape and the icon say it too, because a talent's own colour can
 * be the same red. Put it in a `StatusMessage`, so that it is read out.
 */
export function ErrorBand({ children, size = 'md', busy = false, className }: ErrorBandProps) {
  return (
    <div
      data-testid="error-band"
      className={cn(
        'flex items-start border-error border-l-[3px] bg-error-band text-ink leading-normal',
        SIZE[size].band,
        busy && 'opacity-55 transition-opacity delay-100 motion-reduce:transition-none',
        className,
      )}
    >
      {/* A colour set on an svg itself stays in forced-colours mode, so it's set there too. */}
      <Icon
        name="warning"
        size={size === 'md' ? 'md' : 'sm'}
        className={cn('text-error forced-colors:text-[CanvasText]', SIZE[size].icon)}
      />
      <p className="min-w-0 [overflow-wrap:anywhere]">{children}</p>
    </div>
  );
}

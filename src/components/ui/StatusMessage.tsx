import type { ReactNode } from 'react';

export interface StatusMessageProps {
  /** Count up with every result, so the same words twice in a row are said twice. */
  turn: number;
  /** Trying again: the last result stays to be seen, but is no longer there to be read out. */
  busy?: boolean;
  /** The result, or null while there is none. */
  children: ReactNode;
  className?: string;
  /** Allow `data-*` passthrough (e.g. `data-testid`). */
  [dataAttribute: `data-${string}`]: string | number | boolean | undefined;
}

/**
 * Where the result of a press shows, and is read out (#528). Render it before there is
 * a result, and never hide it: a screen reader only reads what changes inside an area
 * it already knows. `busy` empties it for a screen reader, and a new `turn` replaces
 * the text, so a second failure in the same words is news again.
 */
export function StatusMessage({ turn, busy = false, children, ...rest }: StatusMessageProps) {
  return (
    <div role="status" {...rest}>
      <div key={turn} aria-hidden={busy || undefined}>
        {children}
      </div>
    </div>
  );
}

import Link from 'next/link';
import { Fragment } from 'react';

import type { Summary } from '@/domain/summary/summary';
import { cn } from '@/utils/cn';

export interface SummaryTextProps {
  /** From one of the `build…Summary` functions in `src/domain/summary`. */
  summary: Summary;
}

const LINK =
  'underline decoration-white/40 underline-offset-4 hover:text-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus';

/**
 * A page's summary sentence (#445) as inline text, for the `<p>` the page puts it in:
 * names, dates and numbers with their units don't break across lines, and the
 * links the sentence carries (a talent's branch and unit) stay links.
 *
 * A part that must stay whole is an inline block: it moves to the next line as one
 * piece, and only one longer than a whole line (a very long name on a 320px phone)
 * still wraps inside, so nothing ever runs off the screen.
 */
export function SummaryText({ summary }: SummaryTextProps) {
  return summary.map((part, index) => {
    const nowrap = part.nowrap ? 'inline-block max-w-full' : undefined;
    // biome-ignore lint/suspicious/noArrayIndexKey: a sentence's parts never move.
    if (!part.href && !nowrap) return <Fragment key={index}>{part.text}</Fragment>;
    if (!part.href) {
      return (
        // biome-ignore lint/suspicious/noArrayIndexKey: a sentence's parts never move.
        <span key={index} className={nowrap}>
          {part.text}
        </span>
      );
    }
    return (
      <Link
        // biome-ignore lint/suspicious/noArrayIndexKey: a sentence's parts never move.
        key={index}
        href={part.href}
        data-testid={part.testId}
        className={cn(LINK, nowrap)}
      >
        {part.text}
      </Link>
    );
  });
}

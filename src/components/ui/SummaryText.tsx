import Link from 'next/link';
import { Fragment, type ReactNode } from 'react';

import type { Summary, SummaryPart } from '@/domain/summary/summary';
import { cn } from '@/utils/cn';

export interface SummaryTextProps {
  /** From one of the `build…Summary` functions in `src/domain/summary`. */
  summary: Summary;
}

const LINK =
  'underline decoration-white/40 underline-offset-4 hover:text-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus';

const NOWRAP = 'inline-block max-w-full';

/** Punctuation that must not start a line: it goes with the whole part before it. */
const TRAILING = /^[。、．，.,!?！？:;：；)）」』]+/;

/**
 * A page's summary sentence (#445) as inline text, for the `<p>` the page puts it in:
 * names, dates and numbers with their units don't break across lines, and the
 * links the sentence carries (a talent's branch and unit) stay links.
 *
 * A part that must stay whole is an inline block: it moves to the next line as one
 * piece, and only one longer than a whole line (a very long name on a 320px phone)
 * still wraps inside, so nothing ever runs off the screen. The punctuation right
 * after it (「。」, "),") is in the same block, so it never starts a line on its own.
 *
 * Nothing for an empty summary (#529): it is a text itself, and each page has its own way
 * to say that it has no data.
 */
export function SummaryText({ summary }: SummaryTextProps) {
  const nodes: ReactNode[] = [];
  let carried = '';
  summary.forEach((part, index) => {
    const text = carried ? part.text.slice(carried.length) : part.text;
    carried = '';
    if (part.lineBreak) {
      nodes.push(
        // biome-ignore lint/suspicious/noArrayIndexKey: a sentence's parts never move.
        <Fragment key={index}>
          {text}
          <br />
        </Fragment>,
      );
      return;
    }
    if (!part.nowrap && !part.href) {
      // biome-ignore lint/suspicious/noArrayIndexKey: a sentence's parts never move.
      if (text) nodes.push(<Fragment key={index}>{text}</Fragment>);
      return;
    }
    const next: SummaryPart | undefined = summary[index + 1];
    const trailing =
      part.nowrap && next && !next.nowrap && !next.href
        ? (TRAILING.exec(next.text)?.[0] ?? '')
        : '';
    carried = trailing;
    const inner = part.href ? (
      <Link
        key="link"
        href={part.href}
        data-testid={part.testId}
        className={cn(LINK, part.nowrap && !trailing && NOWRAP)}
      >
        {text}
      </Link>
    ) : (
      text
    );
    if (part.href && !trailing) {
      // biome-ignore lint/suspicious/noArrayIndexKey: a sentence's parts never move.
      nodes.push(<Fragment key={index}>{inner}</Fragment>);
      return;
    }
    nodes.push(
      // biome-ignore lint/suspicious/noArrayIndexKey: a sentence's parts never move.
      <span key={index} className={part.nowrap ? NOWRAP : undefined}>
        {inner}
        {trailing}
      </span>,
    );
  });
  return nodes;
}

/**
 * The one- or two-sentence summary under a page's heading (#445): who a talent is,
 * what a song's page holds, and so on. Search and AI engines quote these, so every
 * number in one is the same value the page shows next to it.
 *
 * A summary is a list of parts, so the page can keep names, dates and numbers with
 * their units on one line, and keep the links a sentence already had (a talent's
 * branch and unit). Only `SummaryText` renders it; `summaryText` gives the plain text.
 */

import type { Locale } from '@/i18n/config';
import { sentenceGap } from '@/i18n/sentences';

export interface SummaryPart {
  text: string;
  /** Never broken across lines: a name, a date, a number with its unit. */
  nowrap?: boolean;
  /** A link the sentence carries, such as the talent's branch. */
  href?: string;
  testId?: string;
  /** The next part starts a new line. `text` is the space before the break, or empty. */
  lineBreak?: boolean;
}

export type Summary = readonly SummaryPart[];

/**
 * A value for a `{token}`. A string is kept on one line. An object can be a link,
 * or be allowed to wrap (`wrap`), for a value that may be long: a song title.
 */
export type SummaryValue =
  | string
  | { text: string; wrap?: boolean; href?: string; testId?: string };

const textOf = (value: SummaryValue | undefined): string =>
  value === undefined ? '' : typeof value === 'string' ? value : value.text;

/**
 * Fill a dictionary sentence. `{token}`s take `values`; `[…]` marks a run that must
 * stay on one line, tokens included: 「[{count}回]」, "[{count} collabs]". Unknown
 * tokens are left out. The brackets are never shown.
 */
export function summaryOf(template: string, values: Record<string, SummaryValue>): SummaryPart[] {
  const parts: SummaryPart[] = [];
  const push = (part: SummaryPart) => {
    if (!part.text) return;
    const last = parts.at(-1);
    // Plain text next to plain text is one part.
    if (last && !part.nowrap && !part.href && !last.nowrap && !last.href) {
      last.text += part.text;
    } else {
      parts.push(part);
    }
  };
  template.split(/\[([^\]]*)\]/).forEach((chunk, index) => {
    if (index % 2 === 1) {
      push({ text: chunk.replace(/\{(\w+)\}/g, (_, key) => textOf(values[key])), nowrap: true });
      return;
    }
    chunk.split(/\{(\w+)\}/).forEach((piece, at) => {
      if (at % 2 === 0) {
        push({ text: piece });
        return;
      }
      const value = values[piece];
      if (value === undefined) return;
      if (typeof value === 'string') {
        // A space is a place to break, not something to keep whole.
        push({ text: value, nowrap: value.trim() !== '' });
        return;
      }
      push({
        text: value.text,
        nowrap: !value.wrap,
        ...(value.href ? { href: value.href } : {}),
        ...(value.testId ? { testId: value.testId } : {}),
      });
    });
  });
  return parts;
}

/** Sentences one after another, with a space between them in English. Nulls are left out. */
export function joinSummaries(
  locale: Locale,
  ...sentences: readonly (Summary | null | undefined)[]
): SummaryPart[] {
  const kept = sentences.filter((sentence): sentence is Summary => !!sentence?.length);
  return kept.flatMap((sentence, index) =>
    index === 0 || !sentenceGap(locale)
      ? [...sentence]
      : [{ text: sentenceGap(locale) }, ...sentence],
  );
}

/** The summary as plain text: what a reader sees, and what tests compare. */
export function summaryText(summary: Summary): string {
  return summary.map((part) => part.text).join('');
}

/** "1 collab" / "{count} collabs": the dictionary's own singular and plural. */
export function countOf(
  count: number,
  format: (value: number) => string,
  forms: { one: string; other: string },
): string {
  return (count === 1 ? forms.one : forms.other).replace('{count}', format(count));
}

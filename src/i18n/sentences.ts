import type { Locale } from './config';

/**
 * What goes between two sentences that come from separate dictionary strings: a
 * space in English, nothing in Japanese, where 「。」 already leaves room. Without
 * it, English reads "can be wrong.Videos imported…" (#431).
 */
export function sentenceGap(locale: Locale): string {
  return locale === 'ja' ? '' : ' ';
}

/** Sentences in one paragraph, with `sentenceGap` between them. Empty parts are left out. */
export function joinSentences(
  locale: Locale,
  ...sentences: readonly (string | null | undefined | false)[]
): string {
  return sentences.filter((sentence) => !!sentence).join(sentenceGap(locale));
}

/**
 * The places in `text` where one sentence runs straight into the next, as in
 * "wrong.Videos". Read the text the way a person sees it (`innerText` in a browser),
 * so that separate blocks aren't counted as joined. The story tests run this on
 * every story (`.storybook/preview.tsx`).
 */
export function findJoinedSentences(text: string): string[] {
  return [...text.matchAll(/\p{Ll}{2}[.!?][”"’)]?\p{Lu}\p{Ll}/gu)].map((match) => match[0]);
}

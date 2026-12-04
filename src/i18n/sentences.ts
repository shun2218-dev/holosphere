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
 * A sentence end, then straight away the start of the next sentence.
 *   1. What the first sentence ends with: a letter of either case, a digit, or a
 *      closing symbol ("wrong.", "2026.", "0%.", "(estimated).", "JP.").
 *   2. The full stop, question or exclamation mark, and maybe a closing quote.
 *   3. The next sentence: a capital that starts a word ("See", "A stream", or an
 *      all-caps word: "JP Gen 0", "FLOW GLOW"), or a number before a word
 *      ("12 videos", "1,101 streams"). A capital with a "." straight after it is an
 *      initial, not a sentence ("U.S.A.").
 */
const JOINED = /([\p{L}\d%)\]”"’])([.!?])([”"’)]?)(\p{Lu}(?!\.)|\d[\d,]*(?=\s+\p{L}))/gu;

/** Abbreviations that a capital can follow straight away: "feat.Suisei", "vs.Pekora". */
const BEFORE_A_NAME = new Set(['feat', 'ft', 'vs']);
/** Abbreviations that a number can follow straight away: "ver.2 Remix", "no.5 stream". */
const BEFORE_A_NUMBER = new Set([
  'ver',
  'vol',
  'no',
  'ep',
  'pt',
  'ch',
  'part',
  'track',
  'op',
  'ed',
]);

/**
 * Domain names and web addresses ("www.YouTube.com", "HoloSphere.app/En"). Their
 * dots aren't sentence ends, so they are taken out first. The name may have
 * capitals, but the top-level domain must be lowercase: "wrong.Me too",
 * "wrong.Info is" and "JP.ID Gen 3" are sentences, not addresses.
 */
const DOMAIN = /\S*\b[\p{L}\d-]+\.(?:com|net|org|jp|io|app|dev|tv|co|me|gg|ai|info|id|xyz)\b\S*/gu;

/**
 * The places in `text` where one sentence runs straight into the next, as in
 * "wrong.Videos". Each is the word before and the start of the next sentence.
 * Decimals ("6.2M", "1.5 hours"), version numbers ("ver.2", "v1.2"), "e.g.",
 * "U.S.A." and domain names pass.
 */
export function findJoinedSentences(text: string): string[] {
  const found: string[] = [];
  const plain = text.replace(DOMAIN, ' ');
  for (const match of plain.matchAll(JOINED)) {
    const [whole, , , , next] = match;
    const start = match.index ?? 0;
    const word = /[\p{L}\d%)\]”"’(]*$/u.exec(plain.slice(0, start + 1))?.[0] ?? '';
    const letters = word.replace(/[^\p{L}]/gu, '').toLowerCase();
    if (/^\d/u.test(next)) {
      // A number after a decimal point or an abbreviation isn't a new sentence.
      if (!/\p{L}{2}$/u.test(word) || BEFORE_A_NUMBER.has(letters)) continue;
    } else if (BEFORE_A_NAME.has(letters)) {
      continue;
    }
    found.push(word.slice(0, -1) + whole);
  }
  return found;
}

/** What a story can set in `parameters.joinedSentences` (`.storybook/preview.tsx`). */
export type JoinedSentencesParameter =
  | false
  | {
      /** Joins that are right in this story, e.g. a video title as it was posted. */
      allow?: readonly string[];
    }
  | undefined;

/**
 * The run-together sentences a story should fail on: none when the story turns the
 * check off with `joinedSentences: false`, and never the ones it allows. An allowed
 * join must be written exactly as the failure prints it ("New.S"); empty strings
 * are ignored.
 */
export function storyJoinedSentences(
  visibleText: string,
  parameter: JoinedSentencesParameter,
): string[] {
  if (parameter === false) return [];
  const allowed = (parameter?.allow ?? []).filter((allow) => allow !== '');
  return findJoinedSentences(visibleText).filter((joined) => !allowed.includes(joined));
}

/**
 * Pure title-term extraction for the analytics pipeline (YOUTUBE_ANALYTICS_SPEC
 * §3.4). Turns a raw stream title into a list of frequency-countable terms with a
 * detected language bucket — **no database, no network, no external NLP library**.
 *
 * Extracted as a pure module (like `_metrics-delta.ts`) so the multi-language
 * segmentation, NFKC normalization, and stopword filtering are unit-tested without
 * a database (see `_terms.test.ts`). The DB driver (`refresh-analytics.ts`) only
 * accumulates the counts these functions produce and writes `talent_terms`.
 *
 * The hard part is the EN / ID / JA roster: Japanese has no spaces, so a naive
 * `split(' ')` produces garbage for half the roster. We use the zero-dependency,
 * built-in **`Intl.Segmenter`** (ICU dictionary, ships with V8/Node) instead of a
 * heavy dependency like kuromoji/MeCab. Its quality is "good enough for a word
 * cloud" — an explicitly accepted trade-off (spec R1).
 *
 * Pipeline (spec §3.4 steps 1–4):
 *   1. Normalize — NFKC (fold width/compatibility, e.g. `マイクラ`), lower-case
 *      Latin, strip URLs, `#hashtags`, `【bracket】` segments, emoji and kaomoji.
 *   2. Segment  — split into maximal script *runs* by Unicode range: CJK runs →
 *      `Intl.Segmenter('ja', { granularity: 'word' })` (dictionary-based, handles
 *      spaceless Japanese); Latin runs (EN/ID) → word boundaries (runs are already
 *      split on whitespace/punctuation, so each Latin run *is* one word).
 *   3. Filter   — drop stopwords/boilerplate (curated EN + ID + JA lists, e.g.
 *      "配信", "歌枠", "the", "and"), pure numbers/dates, and single characters.
 *   4. Aggregate— callers tally occurrences and keep the top-N per talent.
 *
 * `lang` is decided by *script*: kana/kanji → `'ja'`; Latin → the talent's branch
 * language (`'en'` or `'id'`, passed in by the caller — a single token cannot be
 * reliably classified EN-vs-ID, but the hosting talent's hololive branch can);
 * anything else (Hangul, Cyrillic, …) → `'other'`.
 */

/** Detected script bucket stored on `talent_terms.lang`. */
export type TermLang = 'ja' | 'en' | 'id' | 'other';

/** Which language a Latin-script run is labelled as — decided by the host's branch. */
export type LatinLang = 'en' | 'id';

export interface Term {
  /** NFKC-normalized surface form (Latin lower-cased). */
  term: string;
  lang: TermLang;
}

// --------------------------------------------------------------------------
// Stopwords / boilerplate — conservative, curated per language (spec R6).
// Entries are in the SAME normalized form terms are produced in: lower-case
// ASCII for EN/ID, NFKC for JA. Start small; iterate from observed output.
// --------------------------------------------------------------------------

/** English function words + cross-language stream boilerplate. */
export const EN_STOPWORDS: ReadonlySet<string> = new Set([
  // function words
  'the',
  'a',
  'an',
  'and',
  'or',
  'but',
  'of',
  'to',
  'in',
  'on',
  'at',
  'for',
  'with',
  'by',
  'from',
  'as',
  'is',
  'are',
  'am',
  'be',
  'this',
  'that',
  'it',
  'its',
  'im',
  'my',
  'me',
  'we',
  'our',
  'you',
  'your',
  'no',
  'not',
  'so',
  // stream boilerplate / meta
  'new',
  'live',
  'stream',
  'streaming',
  'vod',
  'ft',
  'feat',
  'vs',
  'ep',
  'part',
  'pt',
  'w',
  'hololive',
  'holo',
]);

/** Indonesian function words (conservative subset) for the HoloID branch. */
export const ID_STOPWORDS: ReadonlySet<string> = new Set([
  'yang',
  'dan',
  'di',
  'ke',
  'dari',
  'dengan',
  'untuk',
  'ini',
  'itu',
  'ada',
  'aku',
  'saya',
  'kamu',
  'kita',
  'kami',
  'ya',
  'juga',
  'lagi',
  'mau',
  'akan',
  'sudah',
  'belum',
  'tidak',
  'gak',
  'nggak',
  'biar',
  'buat',
  'sama',
  'atau',
  'jadi',
  'kalau',
  'karena',
  'pada',
  'dalam',
  'oleh',
  'nya',
  'apa',
  'main',
]);

/** Japanese particles/auxiliaries (multi-char; single chars are dropped anyway)
 *  plus recurring stream boilerplate. */
export const JA_STOPWORDS: ReadonlySet<string> = new Set([
  // particles / auxiliaries the segmenter may emit as word-like
  'から',
  'まで',
  'です',
  'ます',
  'する',
  'した',
  'して',
  'いる',
  'ある',
  'こと',
  'これ',
  'それ',
  'さん',
  'ちゃん',
  'くん',
  // grammatical particles / auxiliaries / connectives that the segmenter emits as
  // word-like and that dominated early output by frequency (spec R6 — iterated from
  // observed `talent_terms`). High-confidence noise only; no content nouns/verbs.
  'って',
  'という',
  'より',
  'ない',
  'たい',
  'てる',
  'でも',
  'ても',
  'では',
  'には',
  'など',
  'なる',
  'なっ',
  'やる',
  'けど',
  'のに',
  'だけ',
  'しか',
  'ながら',
  'たち',
  'この',
  'その',
  'あの',
  'どの',
  'よう',
  'そう',
  'とき',
  'ました',
  'ません',
  'でした',
  'ましょ',
  'でしょ',
  'だっ',
  // stream-type boilerplate
  '配信',
  '歌枠',
  '雑談',
  '実況',
  'ゲーム実況',
  '参加',
  '参加型',
  '同時視聴',
  '初見',
  '初配信',
  '記念',
  'ライブ',
  '生放送',
  '朝活',
  '作業用',
]);

/** Indonesian titles freely mix English function words, so fold EN noise in too. */
const ID_STOPWORDS_COMBINED: ReadonlySet<string> = new Set([...EN_STOPWORDS, ...ID_STOPWORDS]);

const EMPTY: ReadonlySet<string> = new Set();

function stopwordsFor(lang: TermLang): ReadonlySet<string> {
  switch (lang) {
    case 'ja':
      return JA_STOPWORDS;
    case 'en':
      return EN_STOPWORDS;
    case 'id':
      return ID_STOPWORDS_COMBINED;
    default:
      return EMPTY;
  }
}

// --------------------------------------------------------------------------
// Normalization (spec §3.4 step 1)
// --------------------------------------------------------------------------

/** URLs — their Latin letters would otherwise segment into junk terms. */
const URL_RE = /\bhttps?:\/\/\S+/gu;
const WWW_RE = /\bwww\.\S+/gu;
/** `#hashtags` / full-width `＃` (NFKC folds ＃→#) — meta, not title content. */
const HASHTAG_RE = /[#＃]\S+/gu;
/** `【bracket】` segments (and friends) — stream-type/host-tag boilerplate. After
 *  NFKC the full-width ASCII brackets ［］ fold to []; the CJK 【】〔〕〚〛 do not. */
const BRACKET_RE = /【[^】]*】|〔[^〕]*〕|〚[^〛]*〛|\[[^\]]*\]/gu;
/** Emoji / pictographs / variation selectors / standalone symbols (e.g. ★ ♪). */
const EMOJI_RE = /\p{Extended_Pictographic}/gu;
/** Skin-tone modifiers, variation selectors, ZWJ, and the keycap combiner. ZWJ and
 *  the keycap combiner are kept out of the character class (they compose emoji, which
 *  trips `noMisleadingCharacterClass`) by listing them as alternation branches. */
const EMOJI_MOD_RE = /[\u{1F3FB}-\u{1F3FF}\u{FE00}-\u{FE0F}]|\u{200D}|\u{20E3}/gu;
const SYMBOL_RE = /\p{So}/gu;

/**
 * NFKC-normalize, lower-case, and strip non-content noise (URLs, hashtags, bracket
 * segments, emoji). The remaining punctuation/whitespace is left in place — it acts
 * as a run boundary during segmentation, so it never needs explicit removal.
 */
export function normalizeTitle(raw: string): string {
  return raw
    .normalize('NFKC')
    .toLowerCase()
    .replace(URL_RE, ' ')
    .replace(WWW_RE, ' ')
    .replace(HASHTAG_RE, ' ')
    .replace(BRACKET_RE, ' ')
    .replace(EMOJI_RE, ' ')
    .replace(EMOJI_MOD_RE, ' ')
    .replace(SYMBOL_RE, ' ');
}

// --------------------------------------------------------------------------
// Script-run segmentation (spec §3.4 step 2)
// --------------------------------------------------------------------------

/** Reused across calls — constructing a Segmenter is comparatively expensive. */
const jaSegmenter = new Intl.Segmenter('ja', { granularity: 'word' });

/** Kana, kanji, and the marks that bind them (々 iteration, ー prolonged sound). */
function isCjk(cp: number): boolean {
  return (
    cp === 0x3005 || // 々 iteration mark (人々, 様々)
    (cp >= 0x3040 && cp <= 0x30ff) || // hiragana + katakana (incl. ー, ヶ)
    (cp >= 0x31f0 && cp <= 0x31ff) || // katakana phonetic extensions
    (cp >= 0x3400 && cp <= 0x4dbf) || // CJK ext. A
    (cp >= 0x4e00 && cp <= 0x9fff) || // CJK unified ideographs
    (cp >= 0xf900 && cp <= 0xfaff) || // CJK compatibility ideographs
    (cp >= 0x20000 && cp <= 0x2ffff) // CJK ext. B+ (supplementary)
  );
}

const LATIN_LETTER_RE = /\p{Script=Latin}/u;
const ANY_LETTER_RE = /\p{L}/u;

type RunKind = 'cjk' | 'latin' | 'other';

interface Run {
  kind: RunKind;
  text: string;
}

/** Per-character class. Digits/apostrophes attach to Latin runs (so "v2", "don't"
 *  stay whole); everything that is not a letter/digit/apostrophe is a boundary. */
function classOf(ch: string): RunKind | 'boundary' {
  const cp = ch.codePointAt(0) ?? 0;
  if (isCjk(cp)) return 'cjk';
  if (LATIN_LETTER_RE.test(ch)) return 'latin';
  if ((cp >= 0x30 && cp <= 0x39) || ch === "'" || ch === '’') return 'latin';
  if (ANY_LETTER_RE.test(ch)) return 'other';
  return 'boundary';
}

/** Split normalized text into maximal runs of one script class (boundaries dropped). */
function splitRuns(normalized: string): Run[] {
  const runs: Run[] = [];
  let kind: RunKind | null = null;
  let buf = '';
  const flush = () => {
    if (kind !== null && buf) runs.push({ kind, text: buf });
    kind = null;
    buf = '';
  };
  for (const ch of normalized) {
    const cls = classOf(ch);
    if (cls === 'boundary') {
      flush();
      continue;
    }
    if (cls !== kind) flush();
    kind = cls;
    buf += ch;
  }
  flush();
  return runs;
}

// --------------------------------------------------------------------------
// Filtering (spec §3.4 step 3)
// --------------------------------------------------------------------------

/** Pure numbers are noise. Date/time separators (`:` `/` `-` `.`) are run
 *  boundaries, so "12:30" already splits into "12"/"30" — each caught here. */
const PURE_NUMBER_RE = /^\d+$/u;

function isKept(term: string, lang: TermLang): boolean {
  if ([...term].length < 2) return false; // single characters (incl. JA particles)
  if (PURE_NUMBER_RE.test(term)) return false;
  // A non-JA token with no letter at all (stray digits/apostrophes) is noise.
  if (lang !== 'ja' && !ANY_LETTER_RE.test(term)) return false;
  return !stopwordsFor(lang).has(term);
}

// --------------------------------------------------------------------------
// Public API
// --------------------------------------------------------------------------

/** Segment already-normalized text into kept terms (CJK via `Intl.Segmenter`). */
export function segmentTerms(normalized: string, latinLang: LatinLang): Term[] {
  const out: Term[] = [];
  for (const run of splitRuns(normalized)) {
    if (run.kind === 'cjk') {
      for (const seg of jaSegmenter.segment(run.text)) {
        if (seg.isWordLike && isKept(seg.segment, 'ja'))
          out.push({ term: seg.segment, lang: 'ja' });
      }
    } else {
      const lang: TermLang = run.kind === 'latin' ? latinLang : 'other';
      if (isKept(run.text, lang)) out.push({ term: run.text, lang });
    }
  }
  return out;
}

/** Full pipeline: normalize → segment → filter a raw title into kept terms. */
export function extractTerms(rawTitle: string, latinLang: LatinLang): Term[] {
  return segmentTerms(normalizeTitle(rawTitle), latinLang);
}

export interface TermCount {
  term: string;
  lang: TermLang;
  count: number;
}

/**
 * Tally a title's terms into `counts` (keyed by `term`), incrementing per
 * occurrence — plain term frequency, which is what a word cloud renders. The first
 * occurrence fixes the term's `lang` (within one talent a Latin term always carries
 * the same `latinLang`, so this never flip-flops).
 */
export function accumulateTerms(
  counts: Map<string, TermCount>,
  rawTitle: string,
  latinLang: LatinLang,
): void {
  for (const { term, lang } of extractTerms(rawTitle, latinLang)) {
    const existing = counts.get(term);
    if (existing) existing.count += 1;
    else counts.set(term, { term, lang, count: 1 });
  }
}

/**
 * Top-`n` terms by count, with a deterministic tie-break (count desc, then term
 * asc) so equal-frequency terms order the same way every run — keeping the rebuild
 * idempotent and diffs stable.
 */
export function topTerms(counts: Map<string, TermCount>, n: number): TermCount[] {
  return [...counts.values()]
    .sort((a, b) => b.count - a.count || (a.term < b.term ? -1 : a.term > b.term ? 1 : 0))
    .slice(0, n);
}

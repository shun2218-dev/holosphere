/**
 * Pure, deterministic tag-normalization logic for the database-level
 * normalization pipeline (`src/scripts/normalize-tags.ts`).
 *
 * The LLM extraction step (`@/ingestion/extract`) fragments topical sub-tags
 * three ways the controlled-vocabulary normaliser in `@/domain/tags` can't fix,
 * because they live *below* the category layer: spelling drift between languages
 * and scripts (`Minecraft` / `マイクラ` / `マインクラフト`), width/casing noise
 * (`ＷＮＦ` / `WNF` / `wnf`), and event names the model simply omits. We can't
 * fix this in the prompt (LLMs are inconsistent across VTuber brackets) and we
 * must not fix it in the read/view layer (per-request grouping would wreck the
 * timeline queries). So the fix is a one-shot, deterministic batch over the
 * already-ingested corpus that maps every raw tag to a single canonical form.
 *
 * This module is the *pure* core of that batch, with NO database or Node
 * dependencies, so every rule is unit-testable in isolation. Two invariants
 * drive the design:
 *
 *   1. Bracket heuristics are authoritative. Japanese titles fence the event /
 *      series name in 【…】 or ［…］ (e.g. `【WNF】わためぇ Night Fever`). A string a
 *      human put inside those brackets is a far more reliable canonical tag than
 *      anything the model inferred, so a *recurring* bracket string wins over a
 *      merge-derived spelling.
 *   2. Merging must never collapse a numbered sequence. `ホロ金策サバイバル` and
 *      `ホロ金策サバイバル2` are different events; `Splatoon 2` and `Splatoon 3`
 *      are different games. `isSafeToMerge` is the hard guard that keeps any two
 *      tags whose version tokens (numbers / Roman numerals / years) differ apart,
 *      no matter how similar their base names look.
 *
 * Heavy NLP is deliberately avoided — everything here is regex + Unicode-aware
 * string matching + a small curated synonym seed for the cross-script cases that
 * no amount of normalisation can bridge (`マイクラ` ≡ `マインクラフト`).
 */

/** 【…】 and ［…］ — the two Japanese bracket pairs that fence event/series names. */
const BRACKET_PATTERNS: readonly RegExp[] = [/【(.*?)】/g, /［(.*?)］/g];

/**
 * Pull the exact strings fenced by Japanese brackets out of a video title.
 *
 * `【WNF】わためぇ Night Fever` → `["WNF"]`. Inner whitespace is trimmed, empties are
 * dropped, and repeats within a single title are de-duplicated while preserving
 * first-seen order. The strings are returned verbatim (no casing/width changes)
 * so they can serve as high-fidelity canonical spellings.
 */
export function extractBracketTags(title: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const pattern of BRACKET_PATTERNS) {
    for (const match of title.matchAll(pattern)) {
      const inner = match[1].trim();
      if (!inner || seen.has(inner)) continue;
      seen.add(inner);
      out.push(inner);
    }
  }
  return out;
}

/** Strict whole-string Roman-numeral validator (1–3999). */
const ROMAN_RE = /^M{0,3}(?:CM|CD|D?C{0,3})(?:XC|XL|L?X{0,3})(?:IX|IV|V?I{0,3})$/;

const isRomanNumeral = (token: string): boolean => token.length > 0 && ROMAN_RE.test(token);

/**
 * Extract the "version tokens" that distinguish entries in a sequence: Arabic
 * numbers, standalone Roman numerals, and (as a subset of the numbers) years.
 *
 * The input is NFKC-normalised first so full-width digits/letters (`２`, `Ⅻ`)
 * collapse to their ASCII forms, then upper-cased so Roman-numeral detection is
 * case-insensitive. Leading zeros are stripped so `07` and `7` compare equal.
 * The result is sorted, making it a comparable multiset.
 */
export function extractVersionTokens(tag: string): string[] {
  const normalized = tag.normalize('NFKC').toUpperCase();
  const tokens: string[] = [];
  for (const match of normalized.matchAll(/\d+/g)) {
    tokens.push(match[0].replace(/^0+(?=\d)/, ''));
  }
  // `\b[IVXLCDM]+\b` grabs whole tokens made only of Roman letters (works in
  // Japanese too: kana/kanji are non-word chars, so a boundary precedes the
  // numerals). The strict validator then rejects look-alikes like `MIX`-in-word.
  for (const match of normalized.matchAll(/\b[IVXLCDM]+\b/g)) {
    if (isRomanNumeral(match[0])) tokens.push(match[0]);
  }
  return tokens.sort();
}

const multisetEqual = (a: readonly string[], b: readonly string[]): boolean =>
  a.length === b.length && a.every((value, index) => value === b[index]);

/**
 * The hard anti-over-merging guard: two tags are safe to merge ONLY if their
 * version tokens match exactly. Differing numbers, Roman numerals, or years make
 * them distinct entries in a sequence and they must stay separate.
 *
 *   isSafeToMerge('ホロ金策サバイバル', 'ホロ金策サバイバル2') === false
 *   isSafeToMerge('Splatoon 2',       'Splatoon 3')        === false
 *   isSafeToMerge('マインクラフト',     'マイクラ')           === true   // no version tokens
 *
 * It is intentionally permissive about *base* similarity (that decision belongs
 * to the grouping/synonym layer); it only ever vetoes a merge, never forces one.
 */
export function isSafeToMerge(tagA: string, tagB: string): boolean {
  return multisetEqual(extractVersionTokens(tagA), extractVersionTokens(tagB));
}

/**
 * The match key used to group spelling variants. NFKC folds width/compatibility
 * differences, lower-casing folds case, and all whitespace is removed so
 * `Dragon Quest` and `DragonQuest` collide. Crucially, digits are KEPT, so
 * numbered variants land in different groups before `isSafeToMerge` is ever
 * consulted.
 */
export function normalizeTagKey(tag: string): string {
  return tag
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s　]+/g, '')
    .trim();
}

/** A curated cluster of spellings that all mean the same thing. */
export interface SynonymGroup {
  /** The canonical (official) spelling every alias collapses to. */
  canonical: string;
  /** Known variant spellings — abbreviations, translations, scripts. */
  aliases: readonly string[];
}

/**
 * Cross-script / abbreviation clusters that normalisation alone cannot bridge
 * (`マイクラ` shares no substring with `マインクラフト`). Kept deliberately small
 * and high-confidence — the bracket and merge heuristics handle the long tail;
 * this seed exists only for the well-known titles the model spells every which
 * way. Canonical spellings follow the official-name convention the extraction
 * prompt already targets (`Minecraft`, not `マイクラ`).
 */
export const SYNONYM_GROUPS: readonly SynonymGroup[] = [
  {
    canonical: 'Minecraft',
    aliases: ['マイクラ', 'マインクラフト', 'まいくら', 'minecraft', 'mc'],
  },
  {
    canonical: 'Apex Legends',
    aliases: ['apex', 'apexlegends', 'エーペックス', 'エーペックスレジェンズ', 'エペ'],
  },
  {
    canonical: 'Splatoon',
    aliases: ['スプラトゥーン', 'スプラ'],
  },
  {
    canonical: 'Mario Kart',
    aliases: ['マリオカート', 'マリカ', 'マリカー'],
  },
  {
    canonical: 'Tetris',
    aliases: ['テトリス', 'ぷよぷよテトリス'],
  },
];

/** normalizeTagKey(alias|canonical) → canonical spelling. */
const SYNONYM_LOOKUP = new Map<string, string>();
for (const group of SYNONYM_GROUPS) {
  SYNONYM_LOOKUP.set(normalizeTagKey(group.canonical), group.canonical);
  for (const alias of group.aliases) {
    SYNONYM_LOOKUP.set(normalizeTagKey(alias), group.canonical);
  }
}

/**
 * Resolve a single tag through the synonym seed. Returns the curated canonical
 * spelling when the tag matches a known cluster (e.g. `マイクラ` → `Minecraft`),
 * otherwise the NFKC-trimmed input unchanged. This is the only step that can
 * bridge spellings with no shared characters; everything else groups by
 * `normalizeTagKey`.
 */
export function canonicalizeTag(tag: string): string {
  const cleaned = tag.normalize('NFKC').trim();
  return SYNONYM_LOOKUP.get(normalizeTagKey(cleaned)) ?? cleaned;
}

/** How a raw tag earned its canonical form — recorded for auditing/rebuilds. */
export type AliasSource = 'bracket' | 'synonym' | 'merge';

/** The canonical decision for one raw tag. */
export interface AliasDecision {
  canonical: string;
  source: AliasSource;
}

interface TagGroup {
  members: Array<{ tag: string; freq: number }>;
  /** A synonym-seed canonical, if any member matched the seed. */
  synonymDisplay?: string;
}

/**
 * Choose the surviving spelling for a merge group: the most frequent, tie-broken
 * by shortest then lexicographically smallest, so the outcome is deterministic
 * regardless of `Map` iteration order.
 */
function pickRepresentative(members: ReadonlyArray<{ tag: string; freq: number }>): string {
  return members.reduce((best, candidate) => {
    if (candidate.freq !== best.freq) return candidate.freq > best.freq ? candidate : best;
    if (candidate.tag.length !== best.tag.length) {
      return candidate.tag.length < best.tag.length ? candidate : best;
    }
    return candidate.tag < best.tag ? candidate : best;
  }).tag;
}

/**
 * Build the full raw-tag → canonical map from corpus statistics.
 *
 * @param tagFrequencies  every distinct raw tag (verbatim spelling) → how often
 *                        it occurs. Frequency drives the merge tie-break.
 * @param bracketCanonicals  authoritative spellings harvested from *recurring*
 *                           title brackets; these win over merge-derived ones.
 *
 * The result maps EVERY input tag (identity entries included) to its decision,
 * so the caller can both persist the non-identity rows as aliases and rewrite
 * streams in one pass. Grouping is by `normalizeTagKey(canonicalizeTag(tag))`
 * (digit-preserving), and every assignment is re-checked with `isSafeToMerge`,
 * so a numbered variant can never inherit another entry's spelling.
 */
export function buildAliasMap(
  tagFrequencies: ReadonlyMap<string, number>,
  bracketCanonicals: readonly string[] = [],
): Map<string, AliasDecision> {
  // 1. Index the authoritative bracket spellings by group key (first spelling wins).
  const bracketByKey = new Map<string, string>();
  for (const raw of bracketCanonicals) {
    const display = raw.normalize('NFKC').trim();
    const key = normalizeTagKey(display);
    if (!display || !key || bracketByKey.has(key)) continue;
    bracketByKey.set(key, display);
  }

  // 2. Bucket every raw tag by its synonym-aware, digit-preserving group key.
  const groups = new Map<string, TagGroup>();
  for (const [tag, freq] of tagFrequencies) {
    const cleaned = tag.normalize('NFKC').trim();
    if (!cleaned) continue;
    const synonym = SYNONYM_LOOKUP.get(normalizeTagKey(cleaned));
    const display = synonym ?? cleaned;
    const key = normalizeTagKey(display);
    let group = groups.get(key);
    if (!group) {
      group = { members: [] };
      groups.set(key, group);
    }
    group.members.push({ tag, freq });
    if (synonym) group.synonymDisplay = synonym;
  }

  // 3. Decide each group's canonical, then assign it to members behind the guard.
  const decisions = new Map<string, AliasDecision>();
  for (const [key, group] of groups) {
    const bracket = bracketByKey.get(key);
    const canonical = bracket ?? group.synonymDisplay ?? pickRepresentative(group.members);
    const source: AliasSource = bracket ? 'bracket' : group.synonymDisplay ? 'synonym' : 'merge';
    for (const { tag } of group.members) {
      // The guard is belt-and-suspenders: digit-preserving keys already split
      // numbered variants into separate groups, but never let a mismatched
      // version token through even if a future synonym/bracket says otherwise.
      const safe = isSafeToMerge(tag, canonical);
      decisions.set(tag, {
        canonical: safe ? canonical : tag.normalize('NFKC').trim(),
        source: safe ? source : 'merge',
      });
    }
  }
  return decisions;
}

/**
 * Apply the canonical mapping to one stream's tags, additionally surfacing any
 * recurring-series bracket tag the title carries (this is what finally catches
 * the event names the model dropped, e.g. `WNF`). Tags are de-duplicated by
 * `normalizeTagKey`, first canonical spelling winning, original order preserved
 * with bracket additions appended last. Purely functional — the caller decides
 * whether the result differs from what's stored and is worth a write.
 *
 * @param resolve  raw tag → canonical (typically an alias-map lookup with a
 *                 `canonicalizeTag` fallback for tags unseen during analysis).
 * @param seriesCanonicals  canonical spellings of recurring brackets that are
 *                          allowed to be *added* to a stream from its title.
 */
export function applyNormalization(
  rawTags: readonly string[],
  title: string,
  resolve: (tag: string) => string,
  seriesCanonicals: ReadonlySet<string>,
): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const push = (tag: string): void => {
    const key = normalizeTagKey(tag);
    if (!key || seen.has(key)) return;
    seen.add(key);
    out.push(tag);
  };

  for (const tag of rawTags) {
    const cleaned = tag.normalize('NFKC').trim();
    if (cleaned) push(resolve(cleaned));
  }
  for (const bracket of extractBracketTags(title)) {
    const canonical = resolve(bracket);
    if (seriesCanonicals.has(canonical)) push(canonical);
  }
  return out;
}

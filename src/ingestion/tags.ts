/**
 * Pure, deterministic tag-normalization logic for the database-level
 * normalization pipeline (`src/scripts/normalize-tags.ts`).
 *
 * The LLM extraction step (`@/ingestion/extract`) fragments topical sub-tags
 * three ways the controlled-vocabulary normaliser in `@/domain/tags` can't fix,
 * because they live *below* the category layer: spelling drift between languages
 * and scripts (`Minecraft` / `マイクラ` / `マインクラフト`), width/casing noise
 * (`ＭＯＬＬＹ` / `Molly`), and event names the model simply omits. We can't fix
 * this in the prompt (LLMs are inconsistent across VTuber brackets) and we must
 * not fix it in the read/view layer (per-request grouping would wreck the
 * timeline queries). So the fix is a one-shot, deterministic batch over the
 * already-ingested corpus that maps every raw tag to a single canonical form.
 *
 * This module is the *pure* core of that batch, with NO database or Node
 * dependencies, so every rule is unit-testable in isolation. Three invariants
 * drive the design — the latter two were tightened after a dry run over the real
 * 53k-row corpus showed naive heuristics corrupting categories and importing
 * host/talent noise from title brackets:
 *
 *   1. Merging must never collapse a numbered sequence. `ホロ金策サバイバル` and
 *      `ホロ金策サバイバル2` are different events; `Splatoon 2` and `Splatoon 3`
 *      are different games. `isSafeToMerge` is the hard guard that keeps any two
 *      tags whose version tokens (numbers / Roman numerals / years) differ apart.
 *   2. The controlled vocabulary is sacred. The fixed `STREAM_CATEGORIES`
 *      (`game`, `chatting`, `3d`, `shorts`, …) power the timeline's filter chips
 *      by *exact string*. The pipeline must never merge a category into a sub-tag
 *      nor re-case it; it only ever folds a stray spelling (`CHATTING`) back to
 *      the official one (`chatting`). The caller supplies them via `TagPolicy`.
 *   3. Bracket heuristics ADD, they don't overwrite. A *recurring* `【…】` / `［…］`
 *      string is a high-fidelity event tag the model often drops (`WNF`), so we
 *      surface it — but title brackets are also full of host attributions
 *      (`獅白ぼたん/ホロライブ`), categories, social hashtags (`#今日のわため`), and
 *      boilerplate, so a bracket is only added when it clears the `TagPolicy`
 *      noise filter, and it NEVER overrides an existing tag's spelling (merge
 *      canonicals come from the raw tags).
 *
 * Two deliberate non-goals: social hashtags (`#…` / `＃…`) are discarded as noise
 * *except* the curated `SERIES_HASHTAGS` allowlist of genuine recurring series
 * (`#今日のわため`); and cross-language titles are kept DISTINCT (`モンハンワールド`
 * and `Monster Hunter` both survive) so the timeline's exact-match chips can
 * filter in either language. Only the curated synonym seed bridges scripts, and
 * only for the handful of titles it explicitly lists.
 *
 * Finally, a curated `KNOWN_SERIES` list catches recurring series the brackets
 * structurally miss — where the title fences the name under a *generic* bracket
 * (`わためぇ Night Fever!!` lives under `【歌枠】`, never `【WNF】`). These are matched
 * by title substring and their canonical tag is *added* to every in-scope stream,
 * completing the tagging the LLM applied only intermittently.
 *
 * The curated synonym seed is the one exception to "not in the read layer" (#383): the
 * normalize-tags batch is not approved to run, so rows written before an alias existed keep
 * their old spelling. New ingests fold only the `foldOnIngest` groups
 * ({@link canonicalizeIngestTag}), and the places that
 * count tags (the talent page's games, `/tags/[tag]`, the nightly tag engagement and
 * milestones) fold through the same seed, so both spellings count as one tag without
 * rewriting the database. It is a map lookup per tag, not grouping.
 *
 * Heavy NLP is deliberately avoided — everything here is regex + Unicode-aware
 * string matching + a small curated synonym seed for the cross-script cases that
 * no amount of normalisation can bridge (`マイクラ` ≡ `マインクラフト`).
 */

import { songKeyFromTag } from '@/domain/song/song-key';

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

/**
 * Fold a title (or tag) into a space- and case-insensitive form for *substring*
 * matching — used by the `KNOWN_SERIES` rule to spot a series phrase inside a
 * longer title (`【歌枠】第１６回！わためぇ Night Fever!! …` → contains
 * `わためぇnightfever`). Same NFKC + lower + de-space folding as `normalizeTagKey`,
 * but without the trailing trim (irrelevant once whitespace is stripped).
 */
export function normalizeForSearch(text: string): string {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s　]+/g, '');
}

/** A curated cluster of spellings that all mean the same thing. */
export interface SynonymGroup {
  /** The canonical (official) spelling every alias collapses to. */
  canonical: string;
  /** Known variant spellings — abbreviations, translations, scripts. */
  aliases: readonly string[];
  /**
   * Also fold these aliases when a new video is ingested (#383, `/api/ingest`). Only for
   * game/topic display tags whose aliases are unambiguous full titles. Never for a group
   * whose canonical is a category slug (that would take a category slot, and `dance`
   * changes music classification) or whose aliases are short generic words (`mc`, `IDOL`),
   * which must not be rewritten in stored rows. Every other group is folded on read only.
   */
  foldOnIngest?: true;
}

/**
 * Cross-script / abbreviation clusters that normalisation alone cannot bridge
 * (`マイクラ` shares no substring with `マインクラフト`). Kept deliberately small
 * and high-confidence — the merge heuristic handles the casing/width long tail;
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
    canonical: 'Mario Kart',
    aliases: ['マリオカート', 'マリカ', 'マリカー'],
  },
  {
    // The specific Switch title, spelled many ways. Kept DISTINCT from the generic
    // `Mario Kart`, from `Mario Kart World`/`Mario Kart 64` (different games — the
    // version guard also blocks those: token `8` ≠ `world`/`64`), and from a bare
    // `Mario Kart 8` (a different release; intentionally not listed).
    canonical: 'Mario Kart 8 Deluxe',
    aliases: [
      'マリオカート8DX',
      'マリカ8DX',
      'Mario Kart 8DX',
      'Mario Kart 8 DX',
      'マリオカート8 デラックス',
      'マリオカートDX8',
      'MK8DX',
    ],
  },
  {
    // 角巻わための企画。「ギリわる」はその略称。`ギリわるTV`(別番組) / `ギリギリダンス`(別物)
    // は含めない。版数差はないので安全にまとまる。
    canonical: 'ギリギリわるくないわため',
    aliases: ['ギリわる'],
  },
  {
    // Capcom's MHW. Canonical matches the `MAJOR_GAME_TAGS` milestone spelling.
    // Kept DISTINCT from the abbreviated `モンハンワールド` (intentionally unmapped so
    // the timeline keeps an exact-match JP chip) and from `Monster Hunter Wilds`.
    canonical: 'Monster Hunter: World',
    aliases: ['モンスターハンター:ワールド'],
  },
  {
    // The Switch MH title; distinct from `Monster Hunter Rise: Sunbreak` (the
    // expansion, key keeps the colon) and `Monster Hunter: World`.
    canonical: 'Monster Hunter Rise',
    aliases: ['モンスターハンターライズ'],
  },
  {
    // Numbered entry; the version guard keeps it apart from `Splatoon 2`.
    canonical: 'Splatoon 3',
    aliases: ['スプラトゥーン3'],
  },
  {
    // 「スト6」「ストリートファイター6」both fold to the official numbered title.
    canonical: 'Street Fighter 6',
    aliases: ['スト6', 'ストリートファイター6'],
  },
  {
    canonical: 'Pokémon Scarlet and Violet',
    aliases: ['ポケモンSV'],
  },
  {
    // Roman-numeral entry; the synonym seed bridges `XI` ↔ `11` (a direct lookup,
    // so the digit-vs-numeral version guard does not apply here).
    canonical: 'Dragon Quest XI S',
    aliases: ['ドラゴンクエスト11S'],
  },
  {
    canonical: 'Ring Fit Adventure',
    aliases: ['リングフィットアドベンチャー'],
  },
  {
    // Since #189 `dance` is a stream CATEGORY, not a topic sub-tag. The alias stays so a raw
    // 踊ってみた spelling still folds onto the canonical id — `normalizeTags` then places it in
    // a category slot, which is exactly where it belongs.
    canonical: 'dance',
    aliases: ['踊ってみた'],
  },
  {
    canonical: 'Electone',
    aliases: ['エレクトーン'],
  },
  {
    canonical: 'Cooking',
    aliases: ['クッキング', '料理'],
  },
  {
    // #383: 「Tetris 99」(105本) と「テトリス99」(67本) が別のタグとして数えられていた。
    // 同じ番号なので版数の判定も通る。
    canonical: 'Tetris 99',
    aliases: ['テトリス99'],
    foldOnIngest: true,
  },
  {
    // #383: the 2021 Steam release of Corpse Party. In the corpus both spellings sit on the
    // same five videos, so they are one topic. The year is a version token, so
    // `buildAliasMap`'s guard would keep them apart in a normalize-tags run; the read side
    // (`canonicalizeTag`) and new ingests (`canonicalizeIngestTag`) fold them. This is a curated pair, NOT a
    // general "drop a trailing (YYYY)" rule: that would merge different games, e.g.
    // `Prey (2006)` / `Prey (2017)` or `DOOM (1993)` / `DOOM (2016)`.
    canonical: 'Corpse Party',
    aliases: ['Corpse Party (2021)'],
    foldOnIngest: true,
  },
  {
    // #707: one game under two names. Not folded at ingest: `ARK` is a short word, not
    // a full title. `ARK: Survival Ascended` is another release and stays apart, but a stream
    // of it tagged only `ARK` is read as this one.
    canonical: 'ARK: Survival Evolved',
    aliases: ['ARK', 'ARK Survival Evolved'],
  },
  // ---- Song titles (epic #198, issue #200) --------------------------------
  // The same folding serves song-name tags: the extraction model sometimes
  // romanizes a title, drifts between kana spellings, or tags a song by its
  // hook lyric instead of its official name — splitting one song's hub into
  // several. Curated, high-confidence clusters only; every alias below was
  // verified against the corpus (each alias's videos are the same song as the
  // canonical's). None carry version tokens, so `isSafeToMerge` never vetoes.
  {
    // フレデリック「オドループ」。「踊ってない夜を知らない」はサビの歌詞であって
    // 曲名ではない(#198 のユーザー報告の実例)。
    canonical: 'オドループ',
    aliases: ['Odorupu', 'Oddloop', '踊ってない夜を知らない'],
  },
  {
    // ツミキ「フォニイ」。小書きィの表記ゆれ+英題ローマ字化。
    canonical: 'フォニイ',
    aliases: ['フォニィ', 'Phony'],
  },
  {
    canonical: 'ビビデバ',
    aliases: ['Bibideba'],
  },
  {
    canonical: '強風オールバック',
    aliases: ['Kyoufuu All Back'],
  },
  {
    // YOASOBI「アイドル」— corpus-measured: every `IDOL` tag use is this song.
    canonical: 'アイドル',
    aliases: ['IDOL'],
  },
  {
    canonical: 'きゅうくらりん',
    aliases: ['Kyu-kurarin'],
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
 * songKeyFromTag(alias|canonical) → canonical spelling. A parallel lookup in
 * *song-key* space (#200): a song-hub URL segment has already been through
 * `songKeyFromTag`, which folds spaces to hyphens — so a multi-word alias like
 * `Kyoufuu All Back` arrives as `kyoufuu-all-back` and can never match the
 * whitespace-stripped `normalizeTagKey` form. Keying by the URL codec itself
 * makes previously shared alias URLs resolvable.
 */
const SONG_KEY_SYNONYM_LOOKUP = new Map<string, string>();
for (const group of SYNONYM_GROUPS) {
  SONG_KEY_SYNONYM_LOOKUP.set(songKeyFromTag(group.canonical), group.canonical);
  for (const alias of group.aliases) {
    SONG_KEY_SYNONYM_LOOKUP.set(songKeyFromTag(alias), group.canonical);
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

/** canonical spelling → the `normalizeTagKey` of every spelling that folds to it. */
const KEYS_BY_CANONICAL = new Map<string, Set<string>>();
for (const [key, canonical] of SYNONYM_LOOKUP) {
  let keys = KEYS_BY_CANONICAL.get(canonical);
  if (!keys) {
    keys = new Set();
    KEYS_BY_CANONICAL.set(canonical, keys);
  }
  keys.add(key);
}

const NO_KEYS: ReadonlySet<string> = new Set();

/**
 * The `normalizeTagKey` of every spelling in `tag`'s synonym cluster (#383), or an empty set
 * when the tag is in none. Lets a reader match stored rows written before an alias existed
 * (`テトリス99` on `/tags/Tetris 99`) with one key lookup per row tag, without canonicalizing
 * every row.
 */
export function synonymKeysOf(tag: string): ReadonlySet<string> {
  return KEYS_BY_CANONICAL.get(canonicalizeTag(tag)) ?? NO_KEYS;
}

/**
 * The canonical spelling to send a tag URL to (#383), or `null` when the tag already is
 * canonical or is in no synonym cluster. `/tags/テトリス99` → `Tetris 99`; a tag outside
 * the seed (or a width-only variant of one) is left alone, so this never redirects a
 * tag the seed doesn't know.
 */
export function canonicalTagRedirect(tag: string): string | null {
  const cleaned = tag.normalize('NFKC').trim();
  const canonical = SYNONYM_LOOKUP.get(normalizeTagKey(cleaned));
  return canonical !== undefined && canonical !== tag ? canonical : null;
}

/** normalizeTagKey(alias) → canonical, for the `foldOnIngest` groups' aliases only. */
const INGEST_LOOKUP = new Map<string, string>();
for (const group of SYNONYM_GROUPS) {
  if (!group.foldOnIngest) continue;
  for (const alias of group.aliases) INGEST_LOOKUP.set(normalizeTagKey(alias), group.canonical);
}

/**
 * The ingest-time fold (#383): an alias of a `foldOnIngest` group becomes its canonical
 * spelling; every other tag is returned exactly as given (no NFKC, no trim, no other
 * synonym), so ingest behaves as before for everything outside those groups.
 */
export function canonicalizeIngestTag(tag: string): string {
  return INGEST_LOOKUP.get(normalizeTagKey(tag)) ?? tag;
}

/**
 * Resolve a decoded song-hub URL segment (or tag) through the synonym seed in
 * song-key space (#200). Unlike {@link canonicalizeTag}, this matches even when
 * the input already went through `songKeyFromTag`'s space→hyphen folding
 * (`kyoufuu-all-back` → `強風オールバック`). Ingestion stores tags as written, so
 * a spelling may also have extra spaces (`Odo Rupu`), which its key has as
 * hyphens. The tag-space lookup ignores spaces, so it is tried without the
 * hyphens. A key can't tell a space from a hyphen, so `Odo-Rupu` matches too.
 * Falls back to the input unchanged — a no-op for anything outside the seed.
 */
export function canonicalTagForSongKey(tag: string): string {
  const key = songKeyFromTag(tag);
  return (
    SONG_KEY_SYNONYM_LOOKUP.get(key) ??
    SYNONYM_LOOKUP.get(key.replaceAll('-', '')) ??
    canonicalizeTag(tag)
  );
}

/**
 * The key to send a song page's URL to (#200), or `null` when the key is already the
 * song's own or is in no synonym cluster. `/music/songs/odorupu` → 「踊る」's key.
 */
export function canonicalSongKeyRedirect(key: string): string | null {
  const canonical = songKeyFromTag(canonicalTagForSongKey(key));
  return canonical !== '' && canonical !== key ? canonical : null;
}

/**
 * A recurring series the bracket heuristic can't catch because its title fences
 * the name in a *generic* bracket (e.g. `わためぇ Night Fever!!` sits under the
 * `【歌枠】` category bracket, never `【WNF】`). Detected by title substring instead.
 */
export interface KnownSeries {
  /** The single canonical tag added to every matching, in-scope stream. */
  canonical: string;
  /** Identifying substring in `normalizeForSearch` form (e.g. `わためぇnightfever`). */
  pattern: string;
  /** When true, streams categorised `shorts` are left untouched (not tag targets). */
  excludeShorts: boolean;
}

/**
 * Caller-supplied guardrails that keep the pipeline conservative. Both maps/sets
 * are keyed by `normalizeTagKey` so lookups are width/case-insensitive.
 */
export interface TagPolicy {
  /**
   * `normalizeTagKey(category)` → the official category spelling. Tags whose key
   * is here are the controlled vocabulary: they pass straight through to their
   * canonical spelling, are never merged into a sub-tag, and are never added from
   * a bracket. (`STREAM_CATEGORIES` from `@/domain/tags`.)
   */
  categories: ReadonlyMap<string, string>;
  /**
   * `normalizeTagKey()` of words/names that must never be *added* as a bracket
   * series tag — talent names plus `hololive`/`VTuber`/announcement boilerplate.
   */
  blockedKeys: ReadonlySet<string>;
  /**
   * `normalizeTagKey()` of the few social hashtags that ARE genuine recurring
   * series and must survive the blanket hashtag filter (e.g. `#今日のわため`). Any
   * hashtag not in this allowlist is discarded as social-media noise.
   * (`SERIES_HASHTAGS`.)
   */
  allowedHashtags: ReadonlySet<string>;
  /**
   * Curated series detected by *title substring* rather than bracket, for series
   * the brackets miss (e.g. `わためぇ Night Fever!!`, fenced only by the generic
   * `【歌枠】`). Each adds its canonical tag to every matching, in-scope stream.
   * (`KNOWN_SERIES`.)
   */
  knownSeries: readonly KnownSeries[];
}

/** A policy with no guardrails — used by tests that exercise raw behaviour. */
export const EMPTY_POLICY: TagPolicy = {
  categories: new Map(),
  blockedKeys: new Set(),
  allowedHashtags: new Set(),
  knownSeries: [],
};

/**
 * Generic words that recur inside title brackets but are never a useful *added*
 * series tag: `hololive`/`VTuber` boilerplate, category synonyms (`歌枠`/`雑談`),
 * and announcement/format scaffolding (`告知`, `ネタバレ`, `参加型`). The pipeline
 * caller folds these (plus the talent roster) into `TagPolicy.blockedKeys`.
 */
export const BRACKET_STOPWORDS: readonly string[] = [
  'hololive',
  'ホロライブ',
  'vtuber',
  'ブイチューバー',
  '歌枠',
  '雑談',
  'フリートーク',
  'freetalk',
  '告知',
  '重大告知',
  'お知らせ',
  '概要欄',
  'ネタバレ',
  'ネタバレ注意',
  'ネタバレあり',
  '耐久',
  '凸待ち',
  'コラボ',
  'collab',
  '参加型',
  '視聴者参加型',
  '初見歓迎',
];

/**
 * Curated allowlist of social hashtags that are genuine *recurring content
 * series* (a regular segment/format), not one-off campaign or talent-identity
 * tags. These survive the blanket hashtag filter; every other `#…` is dropped.
 *
 * Deliberately conservative — extend it as more series are confirmed. The caller
 * folds it into `TagPolicy.allowedHashtags`. Full-width `＃` is handled for free
 * (NFKC folds it to `#` before the lookup).
 */
export const SERIES_HASHTAGS: readonly string[] = [
  '#今日のわため', // Tsunomaki Watame's daily shorts series
];

/**
 * Curated recurring series the bracket heuristic can't catch because the title
 * fences them under a generic `【歌枠】`/`【ゲーム】` bracket rather than a dedicated
 * one. Matched by `normalizeForSearch` substring; the canonical is the dominant
 * spelling already in the corpus, so adding it merely *completes* the partial
 * tagging the LLM left (it dedupes against streams that already carry it).
 *
 * `excludeShorts` honours that the same phrase appears in some Shorts that are
 * NOT part of the series. Extend this list as more under-tagged series surface.
 */
export const KNOWN_SERIES: readonly KnownSeries[] = [
  {
    // 角巻わための歌枠シリーズ。タイトルは「【歌枠】第NN回！わためぇ Night Fever!!」。
    canonical: 'わためぇ Night Fever!!',
    pattern: normalizeForSearch('わためぇ Night Fever'),
    excludeShorts: true,
  },
];

/** How a raw tag earned its canonical form — recorded for auditing/rebuilds. */
export type AliasSource = 'category' | 'synonym' | 'merge';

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
 * @param policy          guardrails; controlled-vocabulary categories are folded
 *                        to their official spelling and never merged with sub-tags.
 *
 * The result maps EVERY input tag (identity entries included) to its decision,
 * so the caller can both persist the non-identity rows as aliases and rewrite
 * streams in one pass. Non-category tags are grouped by
 * `normalizeTagKey(canonicalizeTag(tag))` (digit-preserving) and folded to the
 * most frequent raw spelling (or a synonym-seed canonical); every assignment is
 * re-checked with `isSafeToMerge`, so a numbered variant can never inherit
 * another entry's spelling. Title brackets are deliberately NOT consulted here —
 * they only ever *add* tags (see `applyNormalization`), never re-case existing ones.
 */
export function buildAliasMap(
  tagFrequencies: ReadonlyMap<string, number>,
  policy: TagPolicy = EMPTY_POLICY,
): Map<string, AliasDecision> {
  const decisions = new Map<string, AliasDecision>();
  const groups = new Map<string, TagGroup>();

  for (const [tag, freq] of tagFrequencies) {
    const cleaned = tag.normalize('NFKC').trim();
    if (!cleaned) continue;

    // Controlled vocabulary: fold to the official spelling, never merge it.
    const category = policy.categories.get(normalizeTagKey(cleaned));
    if (category !== undefined) {
      decisions.set(tag, { canonical: category, source: 'category' });
      continue;
    }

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

  for (const group of groups.values()) {
    const canonical = group.synonymDisplay ?? pickRepresentative(group.members);
    const source: AliasSource = group.synonymDisplay ? 'synonym' : 'merge';
    for (const { tag } of group.members) {
      // Belt-and-suspenders: digit-preserving keys already split numbered
      // variants into separate groups, but never let a mismatched version token
      // through even if a future synonym says otherwise.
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
 * A social hashtag (`#…` or full-width `＃…`) — usually a campaign/community
 * handle, not a content tag. NFKC folds the full-width `＃` (U+FF03) to ASCII `#`,
 * so one prefix check covers both spellings.
 */
export function isHashtag(tag: string): boolean {
  return tag.normalize('NFKC').trim().startsWith('#');
}

/** A hashtag the pipeline keeps: only those on the policy allowlist survive. */
const isAllowedHashtag = (tag: string, policy: TagPolicy): boolean =>
  isHashtag(tag) && policy.allowedHashtags.has(normalizeTagKey(tag));

/**
 * Decide whether a bracket string is clean enough to be *added* to a stream as a
 * recurring-series tag. Rejects empties, over-long fragments, social hashtags
 * (unless allowlisted in `policy.allowedHashtags`), controlled categories (those
 * are added by the LLM, not by us), and the noise that fills Japanese stream
 * titles: host attributions (`talent/ホロライブ`), `hololive` / `VTuber` markers,
 * and any blocked word/talent name from the policy.
 */
export function isAddableSeries(display: string, policy: TagPolicy = EMPTY_POLICY): boolean {
  const cleaned = display.normalize('NFKC').trim();
  if (!cleaned || cleaned.length > 30) return false;
  // Hashtags: only the explicitly allowlisted recurring series survive; that
  // allowlist also overrides the generic noise filters below (it is curated).
  if (isHashtag(cleaned)) return isAllowedHashtag(cleaned, policy);
  const key = normalizeTagKey(cleaned);
  if (!key) return false;
  if (policy.categories.has(key)) return false;
  if (policy.blockedKeys.has(key)) return false;
  // Host-attribution signature: a "/" almost always means `name / agency`, and an
  // embedded hololive/VTuber marker is never a topical series tag.
  if (cleaned.includes('/')) return false;
  if (/ホロライブ|hololive|vtuber/i.test(cleaned)) return false;
  // A bracket that *contains* a blocked talent name (e.g. `#今日のわため`) is noise.
  for (const blocked of policy.blockedKeys) {
    if (blocked.length >= 2 && key.includes(blocked)) return false;
  }
  return true;
}

/**
 * From per-bracket corpus stats, pick the canonical spellings of the *recurring*
 * series worth surfacing: those seen on at least `threshold` titles that clear
 * `isAddableSeries`. The chosen spelling is run through the synonym seed so an
 * added series uses its canonical form.
 *
 * @param bracketStats  `normalizeTagKey(bracket)` → `{ display, count }`, where
 *                      `display` is the dominant spelling chosen by the caller.
 */
export function selectSeriesTags(
  bracketStats: ReadonlyMap<string, { display: string; count: number }>,
  threshold: number,
  policy: TagPolicy = EMPTY_POLICY,
): Set<string> {
  const series = new Set<string>();
  for (const { display, count } of bracketStats.values()) {
    if (count < threshold) continue;
    if (!isAddableSeries(display, policy)) continue;
    series.add(canonicalizeTag(display));
  }
  return series;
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
 * @param seriesCanonicals  canonical spellings of recurring brackets that may be
 *                          *added* to a stream from its title (`selectSeriesTags`).
 * @param policy  controlled-vocabulary categories are passed through to their
 *                official spelling and are never re-cased by the resolver.
 */
export function applyNormalization(
  rawTags: readonly string[],
  title: string,
  resolve: (tag: string) => string,
  seriesCanonicals: ReadonlySet<string>,
  policy: TagPolicy = EMPTY_POLICY,
): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const push = (tag: string): void => {
    // Social hashtags are dropped whatever their source (a raw LLM tag or a
    // bracket) UNLESS allowlisted as a known recurring series — so only curated
    // hashtags like `#今日のわため` can reach the canonical `tags`.
    if (isHashtag(tag) && !isAllowedHashtag(tag, policy)) return;
    const key = normalizeTagKey(tag);
    if (!key || seen.has(key)) return;
    seen.add(key);
    out.push(tag);
  };

  for (const tag of rawTags) {
    const cleaned = tag.normalize('NFKC').trim();
    if (!cleaned) continue;
    const category = policy.categories.get(normalizeTagKey(cleaned));
    push(category ?? resolve(cleaned));
  }
  for (const bracket of extractBracketTags(title)) {
    const canonical = resolve(canonicalizeTag(bracket));
    if (seriesCanonicals.has(canonical)) push(canonical);
  }
  // Known series the brackets miss: add the canonical when the *title* carries the
  // series phrase (e.g. `わためぇ Night Fever!!` under `【歌枠】`), completing the
  // tagging the LLM applied only intermittently. `push` dedupes against streams
  // that already carry it, so the tag's count converges to the title count.
  if (policy.knownSeries.length > 0) {
    const searchTitle = normalizeForSearch(title);
    const isShort = rawTags.some((tag) => normalizeTagKey(tag) === 'shorts');
    for (const series of policy.knownSeries) {
      if (series.excludeShorts && isShort) continue;
      if (searchTitle.includes(series.pattern)) push(series.canonical);
    }
  }
  return out;
}

/**
 * Word-cloud geometry — pure size-scaling + deterministic, collision-free word
 * placement (UI_SPEC §3.2). Like every other `src/domain/` builder
 * (`computeOrbitalLayout`, `buildActivityHeatmap`), this is **framework-free and
 * deterministic**: no DOM, no time, no randomness — the same terms always produce
 * the same picture, so it is exhaustively unit-testable and the component stays a
 * thin renderer.
 *
 * Two pure steps:
 *
 *   1. **Size scale** — map each term's `count` onto a font size between
 *      `minFontSize` and `maxFontSize`. A √-scale (not linear) keeps the rare
 *      blockbuster term from dwarfing everything: title-term frequencies are
 *      heavily skewed, so the square root compresses the long head.
 *   2. **Placement** — lay the largest terms out first along an Archimedean
 *      spiral from the centre, accepting the first position whose (padded) bounding
 *      box clears every already-placed box. Spiralling outward from the centre is
 *      the classic word-cloud strategy; doing it over a fixed spiral with no
 *      randomness makes it reproducible.
 *
 * Text metrics are **estimated** (there is no DOM to measure against on the
 * server): CJK glyphs are ~1 em wide, Latin/other ~0.56 em. A small `padding`
 * gap is baked into the collision test so the rendered glyphs never touch even
 * though the estimate is approximate.
 */

/** Detected script bucket stored on `talent_terms.lang` (mirrors `_terms.ts`). */
export type TermLang = 'ja' | 'en' | 'id' | 'other';

/** One talent's title term and how often it appears — the builder's input. */
export interface TermFrequency {
  term: string;
  lang: TermLang;
  count: number;
}

export interface WordCloudOptions {
  /** Smallest rendered font size (px), for the least-frequent term. Default 13. */
  minFontSize?: number;
  /** Largest rendered font size (px), for the most-frequent term. Default 44. */
  maxFontSize?: number;
  /** Cap on placed words (the read layer already takes the top ~50). Default 50. */
  maxWords?: number;
  /** Gap (px) reserved around each word's box in the collision test. Default 4. */
  padding?: number;
}

/** A single word, sized and positioned. `x`/`y` are the glyph's centre point. */
export interface PlacedWord {
  term: string;
  lang: TermLang;
  count: number;
  fontSize: number;
  /** Horizontal centre (use `text-anchor="middle"`). */
  x: number;
  /** Vertical centre (use `dominant-baseline="central"`). */
  y: number;
  /** Estimated rendered glyph box, for the consumer's `viewBox` reasoning. */
  width: number;
  height: number;
}

export interface WordCloudLayout {
  words: PlacedWord[];
  /** Tight bounding box of all placed words; the SVG `viewBox` is `0 0 w h`. */
  width: number;
  height: number;
  /** Frequency range actually rendered (for a legend / "x–y mentions" copy). */
  minCount: number;
  maxCount: number;
}

const DEFAULT_MIN_FONT = 13;
const DEFAULT_MAX_FONT = 44;
const DEFAULT_MAX_WORDS = 50;
const DEFAULT_PADDING = 4;

// Spiral sampling. `ANGLE_STEP` is the radians advanced per candidate; `RADIUS_STEP`
// is the radius gained per radian (Archimedean r = RADIUS_STEP·θ). `MAX_STEPS`
// bounds the search so placement always terminates — a word that somehow cannot be
// placed is dropped at the last candidate rather than looping forever.
const ANGLE_STEP = 0.45;
const RADIUS_STEP = 2.0;
const MAX_STEPS = 5000;

/** A fresh empty layout (never a shared instance, so callers can't alias it). */
const emptyLayout = (): WordCloudLayout => ({
  words: [],
  width: 0,
  height: 0,
  minCount: 0,
  maxCount: 0,
});

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Kana / kanji / full-width glyphs render ~1 em wide; everything else is narrower. */
function isWideChar(cp: number): boolean {
  return (
    cp === 0x3005 || // 々 iteration mark
    (cp >= 0x3040 && cp <= 0x30ff) || // hiragana + katakana
    (cp >= 0x31f0 && cp <= 0x31ff) || // katakana phonetic extensions
    (cp >= 0x3400 && cp <= 0x4dbf) || // CJK ext. A
    (cp >= 0x4e00 && cp <= 0x9fff) || // CJK unified ideographs
    (cp >= 0xf900 && cp <= 0xfaff) || // CJK compatibility ideographs
    (cp >= 0xff00 && cp <= 0xffef) || // full-width forms
    (cp >= 0x20000 && cp <= 0x2ffff) // CJK ext. B+ (supplementary)
  );
}

/** Estimate a term's rendered width (px) at `fontSize` without a DOM to measure. */
function estimateWidth(term: string, fontSize: number): number {
  let emUnits = 0;
  for (const ch of term) {
    emUnits += isWideChar(ch.codePointAt(0) ?? 0) ? 1.0 : 0.56;
  }
  return emUnits * fontSize;
}

/** Standard axis-aligned bounding-box overlap test. */
function overlaps(a: Box, b: Box): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

/**
 * Lay out term frequencies into a deterministic, collision-free word cloud.
 *
 * Terms are placed largest-first (count desc, then term asc, so the order — and
 * therefore the whole layout — is stable across runs). Returns an empty layout for
 * empty input; a non-positive `maxWords` likewise yields no words.
 */
export function buildWordCloudLayout(
  terms: readonly TermFrequency[],
  options: WordCloudOptions = {},
): WordCloudLayout {
  const minFontSize = options.minFontSize ?? DEFAULT_MIN_FONT;
  const maxFontSize = options.maxFontSize ?? DEFAULT_MAX_FONT;
  const maxWords = options.maxWords ?? DEFAULT_MAX_WORDS;
  const padding = options.padding ?? DEFAULT_PADDING;

  if (terms.length === 0 || maxWords <= 0) return emptyLayout();

  // Deterministic order: most frequent first, ties broken by term so equal-count
  // words always land in the same slots.
  const ordered = [...terms]
    .sort((a, b) => b.count - a.count || (a.term < b.term ? -1 : a.term > b.term ? 1 : 0))
    .slice(0, maxWords);

  const maxCount = ordered[0].count;
  const minCount = ordered[ordered.length - 1].count;

  // √-scale: compresses the skewed head so one runaway term doesn't swamp the cloud.
  const sqrtMin = Math.sqrt(minCount);
  const sqrtSpan = Math.sqrt(maxCount) - sqrtMin;
  const fontFor = (count: number): number => {
    if (sqrtSpan === 0) return (minFontSize + maxFontSize) / 2; // all equal
    const norm = (Math.sqrt(count) - sqrtMin) / sqrtSpan;
    return minFontSize + norm * (maxFontSize - minFontSize);
  };

  const placedBoxes: Box[] = [];
  const placed: PlacedWord[] = [];

  for (const { term, lang, count } of ordered) {
    const fontSize = fontFor(count);
    const width = estimateWidth(term, fontSize);
    const height = fontSize;
    const boxW = width + padding;
    const boxH = height + padding;

    // Walk the spiral until the padded box clears everything already placed.
    let cx = 0;
    let cy = 0;
    for (let step = 0; step < MAX_STEPS; step += 1) {
      const theta = step * ANGLE_STEP;
      const r = RADIUS_STEP * theta;
      cx = r * Math.cos(theta);
      cy = r * Math.sin(theta);
      const box: Box = { x: cx - boxW / 2, y: cy - boxH / 2, w: boxW, h: boxH };
      if (!placedBoxes.some((other) => overlaps(box, other))) break;
    }

    placedBoxes.push({ x: cx - boxW / 2, y: cy - boxH / 2, w: boxW, h: boxH });
    placed.push({ term, lang, count, fontSize, x: cx, y: cy, width, height });
  }

  // Shift everything into a positive, tight viewBox (origin at 0,0).
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const box of placedBoxes) {
    if (box.x < minX) minX = box.x;
    if (box.y < minY) minY = box.y;
    if (box.x + box.w > maxX) maxX = box.x + box.w;
    if (box.y + box.h > maxY) maxY = box.y + box.h;
  }

  for (const word of placed) {
    word.x -= minX;
    word.y -= minY;
  }

  return {
    words: placed,
    width: maxX - minX,
    height: maxY - minY,
    minCount,
    maxCount,
  };
}

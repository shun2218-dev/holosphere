import { describe, expect, it } from 'vitest';

import {
  buildWordCloudLayout,
  type PlacedWord,
  type TermFrequency,
  type WordCloudLayout,
} from './word-cloud';

const term = (t: string, count: number, lang: TermFrequency['lang'] = 'en'): TermFrequency => ({
  term: t,
  lang,
  count,
});

/** The padding-free glyph box centred on a word, as the consumer would render it. */
const boxOf = (w: PlacedWord) => ({
  x: w.x - w.width / 2,
  y: w.y - w.height / 2,
  w: w.width,
  h: w.height,
});

const aabbOverlap = (a: ReturnType<typeof boxOf>, b: ReturnType<typeof boxOf>): boolean =>
  a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

const findWord = (layout: WordCloudLayout, t: string): PlacedWord => {
  const w = layout.words.find((word) => word.term === t);
  if (!w) throw new Error(`term "${t}" not placed`);
  return w;
};

describe('buildWordCloudLayout', () => {
  it('returns an empty layout for no terms', () => {
    expect(buildWordCloudLayout([])).toEqual({
      words: [],
      width: 0,
      height: 0,
      minCount: 0,
      maxCount: 0,
    });
  });

  it('scales font size monotonically with count (rarer < commoner)', () => {
    const layout = buildWordCloudLayout([term('rare', 1), term('mid', 10), term('common', 100)]);
    const rare = findWord(layout, 'rare');
    const mid = findWord(layout, 'mid');
    const common = findWord(layout, 'common');
    expect(rare.fontSize).toBeLessThan(mid.fontSize);
    expect(mid.fontSize).toBeLessThan(common.fontSize);
  });

  it('honours the min/max font-size bounds', () => {
    const layout = buildWordCloudLayout([term('a', 1), term('b', 50)], {
      minFontSize: 10,
      maxFontSize: 30,
    });
    const sizes = layout.words.map((w) => w.fontSize);
    expect(Math.min(...sizes)).toBeCloseTo(10);
    expect(Math.max(...sizes)).toBeCloseTo(30);
  });

  it('gives every word the mid font size when all counts are equal', () => {
    const layout = buildWordCloudLayout([term('a', 5), term('b', 5), term('c', 5)], {
      minFontSize: 10,
      maxFontSize: 40,
    });
    for (const w of layout.words) expect(w.fontSize).toBeCloseTo(25);
  });

  it('is deterministic — identical input yields identical output', () => {
    const terms = [term('alpha', 30), term('beta', 12), term('gamma', 12), term('delta', 3)];
    expect(buildWordCloudLayout(terms)).toEqual(buildWordCloudLayout(terms));
  });

  it('places words collision-free (glyph boxes never overlap)', () => {
    const terms = Array.from({ length: 24 }, (_, i) => term(`word${i}`, 24 - i));
    const layout = buildWordCloudLayout(terms);
    expect(layout.words).toHaveLength(24);
    for (let i = 0; i < layout.words.length; i += 1) {
      for (let j = i + 1; j < layout.words.length; j += 1) {
        expect(aabbOverlap(boxOf(layout.words[i]), boxOf(layout.words[j]))).toBe(false);
      }
    }
  });

  it('keeps every glyph box inside the reported [0,width]×[0,height] viewBox', () => {
    const terms = Array.from({ length: 15 }, (_, i) => term(`t${i}`, 15 - i));
    const layout = buildWordCloudLayout(terms);
    for (const w of layout.words) {
      const box = boxOf(w);
      expect(box.x).toBeGreaterThanOrEqual(-1e-6);
      expect(box.y).toBeGreaterThanOrEqual(-1e-6);
      expect(box.x + box.w).toBeLessThanOrEqual(layout.width + 1e-6);
      expect(box.y + box.h).toBeLessThanOrEqual(layout.height + 1e-6);
    }
  });

  it('caps the number of words and keeps the most frequent', () => {
    const terms = Array.from({ length: 100 }, (_, i) => term(`w${i}`, i + 1));
    const layout = buildWordCloudLayout(terms, { maxWords: 10 });
    expect(layout.words).toHaveLength(10);
    expect(layout.maxCount).toBe(100);
    expect(layout.minCount).toBe(91); // top 10 counts are 91..100
    expect(layout.words.some((w) => w.term === 'w99')).toBe(true); // count 100
    expect(layout.words.some((w) => w.term === 'w0')).toBe(false); // count 1, dropped
  });

  it('returns no words for a non-positive maxWords', () => {
    expect(buildWordCloudLayout([term('a', 1)], { maxWords: 0 }).words).toHaveLength(0);
  });

  it('estimates CJK glyphs as wider than Latin at equal font size', () => {
    const cjk = buildWordCloudLayout([term('日本語', 1, 'ja')]).words[0];
    const latin = buildWordCloudLayout([term('abc', 1, 'en')]).words[0];
    // Same 3 characters, same font size, but CJK is ~1em vs Latin ~0.56em wide.
    expect(cjk.fontSize).toBeCloseTo(latin.fontSize);
    expect(cjk.width).toBeGreaterThan(latin.width);
  });
});

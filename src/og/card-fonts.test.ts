import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { CARD_FONT_DIR, CARD_FONT_FILES, CARD_FONT_WEIGHTS, loadCardFonts } from './card-fonts';
import { allRootCardText } from './root-card';

/**
 * The code points a TrueType font maps to a glyph, read from its `cmap` table
 * (formats 4 and 12, which is what fonts carry for Unicode).
 */
function codePoints(font: Buffer): Set<number> {
  const tables = font.readUInt16BE(4);
  let cmap = -1;
  for (let i = 0; i < tables; i++) {
    const record = 12 + 16 * i;
    if (font.toString('latin1', record, record + 4) === 'cmap') {
      cmap = font.readUInt32BE(record + 8);
    }
  }
  if (cmap < 0) throw new Error('no cmap table');

  const found = new Set<number>();
  const subtables = font.readUInt16BE(cmap + 2);
  for (let i = 0; i < subtables; i++) {
    const offset = cmap + font.readUInt32BE(cmap + 4 + 8 * i + 4);
    const format = font.readUInt16BE(offset);
    if (format === 4) {
      const segments = font.readUInt16BE(offset + 6) / 2;
      const ends = offset + 14;
      const starts = ends + 2 * segments + 2;
      const deltas = starts + 2 * segments;
      const rangeOffsets = deltas + 2 * segments;
      for (let s = 0; s < segments; s++) {
        const end = font.readUInt16BE(ends + 2 * s);
        const start = font.readUInt16BE(starts + 2 * s);
        const delta = font.readInt16BE(deltas + 2 * s);
        const rangeOffset = font.readUInt16BE(rangeOffsets + 2 * s);
        for (let c = start; c <= end && c !== 0xffff; c++) {
          let glyph: number;
          if (rangeOffset === 0) glyph = (c + delta) & 0xffff;
          else {
            const at = rangeOffsets + 2 * s + rangeOffset + 2 * (c - start);
            const raw = font.readUInt16BE(at);
            glyph = raw === 0 ? 0 : (raw + delta) & 0xffff;
          }
          if (glyph !== 0) found.add(c);
        }
      }
    } else if (format === 12) {
      const groups = font.readUInt32BE(offset + 12);
      for (let g = 0; g < groups; g++) {
        const group = offset + 16 + 12 * g;
        const start = font.readUInt32BE(group);
        const end = font.readUInt32BE(group + 4);
        for (let c = start; c <= end; c++) found.add(c);
      }
    }
  }
  return found;
}

describe('the share card font', () => {
  const needed = [...new Set(allRootCardText())].filter((char) => char.trim() !== '');

  for (const weight of CARD_FONT_WEIGHTS) {
    it(`weight ${weight} holds every character the card draws, so nothing is tofu`, () => {
      const font = readFileSync(join(process.cwd(), CARD_FONT_DIR, CARD_FONT_FILES[weight]));
      const have = codePoints(font);
      const missing = needed.filter((char) => !have.has(char.codePointAt(0) ?? -1));
      // If this fails, run `npx tsx scripts/brand/build-card-fonts.ts`.
      expect(missing).toEqual([]);
    });
  }

  it('reads the font honestly: a character the card never draws is not there', () => {
    const font = readFileSync(join(process.cwd(), CARD_FONT_DIR, CARD_FONT_FILES[300]));
    const have = codePoints(font);
    expect(have.has('タ'.codePointAt(0) ?? -1)).toBe(true);
    expect(have.has('鬱'.codePointAt(0) ?? -1)).toBe(false);
  });

  it('stays small: the files are subsets, not the whole font', () => {
    for (const weight of CARD_FONT_WEIGHTS) {
      const font = readFileSync(join(process.cwd(), CARD_FONT_DIR, CARD_FONT_FILES[weight]));
      expect(font.byteLength).toBeLessThan(200_000);
    }
  });

  it('ships the licence beside the fonts', () => {
    const licence = readFileSync(join(process.cwd(), CARD_FONT_DIR, 'OFL.txt'), 'utf8');
    expect(licence).toContain('SIL Open Font License');
  });

  it('loads all three weights from disk', async () => {
    const fonts = await loadCardFonts();
    expect(fonts.map((font) => font.weight)).toEqual([300, 400, 500]);
    expect(fonts.every((font) => font.name === 'IBM Plex Sans JP')).toBe(true);
  });
});

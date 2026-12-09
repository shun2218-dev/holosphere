import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { codePoints } from './font-cmap';
import { loadOgFonts, OG_FONT_DIR, OG_FONT_FAMILY, OG_FONT_FILES, OG_FONT_WEIGHTS } from './fonts';

/**
 * Every character of JIS X 0208 (rows 1 to 84: symbols, kana, Latin, Greek,
 * Cyrillic and both kanji levels), as the WHATWG EUC-JP decoder maps them.
 */
function jisX0208(): string[] {
  const decoder = new TextDecoder('euc-jp');
  const chars: string[] = [];
  for (let row = 1; row <= 84; row++) {
    for (let cell = 1; cell <= 94; cell++) {
      const char = decoder.decode(Uint8Array.of(0xa0 + row, 0xa0 + cell));
      if (char !== '�') chars.push(char);
    }
  }
  return chars;
}

/**
 * The one JIS X 0208 character Google's Noto Sans JP leaves out (U+2252, which
 * appears twice in the table). `next/og`'s fallback can't draw it either (its
 * fetch fails), so it shows as an empty box; we accept that for one rare symbol.
 */
const KNOWN_GAPS = new Set(['≒']);

const read = (weight: (typeof OG_FONT_WEIGHTS)[number]) =>
  readFileSync(join(process.cwd(), OG_FONT_DIR, OG_FONT_FILES[weight]));

afterEach(() => {
  vi.restoreAllMocks();
});

describe('the song and milestone card font (#454)', () => {
  const jis = jisX0208();

  it('reads JIS X 0208 in full, so the coverage check below means something', () => {
    expect(jis.length).toBeGreaterThan(6_800);
    expect(jis).toContain('あ');
    expect(jis).toContain('凜');
  });

  for (const weight of OG_FONT_WEIGHTS) {
    it(`weight ${weight} holds JIS X 0208, so a Japanese title is never tofu`, () => {
      const have = codePoints(read(weight));
      const missing = jis.filter((char) => !have.has(char.codePointAt(0) ?? -1));
      expect(new Set(missing)).toEqual(KNOWN_GAPS);
    });

    it(`weight ${weight} holds printable ASCII and the text the cards draw around a title`, () => {
      const have = codePoints(read(weight));
      const ascii = Array.from({ length: 0x7e - 0x20 + 1 }, (_, i) =>
        String.fromCharCode(0x20 + i),
      );
      const extra = [...'·ー〜♪！？「」『』（）・…é'];
      const missing = [...ascii, ...extra].filter((char) => !have.has(char.codePointAt(0) ?? -1));
      expect(missing).toEqual([]);
    });
  }

  it('reads the font honestly: a character it does not have is not there', () => {
    // Hangul is outside Noto Sans JP; `next/og`'s own fallback draws it.
    expect(codePoints(read(400)).has('한'.codePointAt(0) ?? -1)).toBe(false);
  });

  it('ships the licence and the note on where the font comes from', () => {
    const licence = readFileSync(join(process.cwd(), OG_FONT_DIR, 'OFL.txt'), 'utf8');
    expect(licence).toContain('SIL Open Font License');
    const readme = readFileSync(join(process.cwd(), OG_FONT_DIR, 'README.md'), 'utf8');
    expect(readme).toContain('Noto Sans JP');
    expect(readme).toContain('unmodified');
  });

  it('loads both weights from disk, without fetching anything', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const fonts = await loadOgFonts();
    expect(fonts?.map((font) => font.weight)).toEqual([400, 700]);
    expect(fonts?.every((font) => font.name === OG_FONT_FAMILY)).toBe(true);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('hands back the same array every time, so Satori parses each font once', async () => {
    const first = await loadOgFonts();
    expect(await loadOgFonts()).toBe(first);
  });
});

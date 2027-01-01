import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { stripComments, uiFiles } from './source-files';

/**
 * Guard for issues #231 and #234: UI symbols come from the shared `Icon` SVGs
 * (`arrow-right`, `check`, `caret-down`, …), never from raw text glyphs.
 *
 * Why a lint-style test rather than a rendering one: the failure mode is a
 * *future* component typing `<span aria-hidden>→</span>` because that is the
 * quickest thing to reach for. Text glyphs render in whatever the viewer's font
 * stack supplies, so their weight and baseline drift per platform and clash with
 * the surrounding line art — the same reason issue #191 replaced the decorative
 * emoji. The ▲/▽ pair was worse still: filled-up against hollow-down gave
 * "rising" more visual weight than "falling", editorialising a neutral fact.
 *
 * Scope is everything that reaches the screen: JSX under `src/components` and
 * `src/app`, plus the locale dictionaries (a label is just as visible as a glyph
 * typed into a component — `backToCatalog` really did carry a `←`, and two
 * `nowRising` strings carried a `▲`).
 *
 * Deliberately NOT caught:
 *   - Glyphs inside *comments*. `a → b` is this codebase's idiom for "maps to"
 *     and appears in well over a hundred doc blocks.
 *   - Typography that is not a symbol: the `·` separator, the `—` used as a
 *     no-value placeholder, and the `×` in "3× its usual pace" (a
 *     dictionary string). Those are text,
 *     and an SVG in their place would be wrong.
 */

/** Symbols that must be icons: arrows, the selected-state check, carets, the ×, the menu. */
const GLYPHS = '→←↑↓⟶⟵➡⬅⇒⇐✓✔☑▲▼△▽▴▾▸◂►◄▶◀↗↘›‹»«❯❮×✕✖☰';

/** The ones a file says as text, and so may use. Every other glyph still fails there. */
const ALLOWED: Record<string, string> = {
  // The day before and after, on the clock. Its caption quotes them as text.
  'src/components/ActivityHeatmap/ActivityHeatmap.tsx': '‹›',
  // 「‹ は前の日」 and "3× its usual pace".
  'src/i18n/dictionaries/en.json': '‹›×',
  'src/i18n/dictionaries/ja.json': '‹›×',
};

/** The names HTML has for them. `&rarr;` and `&#8594;` look like code, and draw the same glyph. */
const ENTITIES: Record<string, string> = {
  rarr: '→',
  larr: '←',
  uarr: '↑',
  darr: '↓',
  rArr: '⇒',
  lArr: '⇐',
  rsaquo: '›',
  lsaquo: '‹',
  raquo: '»',
  laquo: '«',
  times: '×',
  check: '✓',
  utrif: '▴',
  dtrif: '▾',
  rtrif: '▸',
  ltrif: '◂',
};

/** Writes escaped characters out: `&rsaquo;`, `&#8250;`, `&#x203a;`, `\u203a`, `\u{203a}` and CSS's `\203A`. */
function decodeEscapes(source: string): string {
  const char = (code: number) => (code <= 0x10ffff ? String.fromCodePoint(code) : '');
  return source
    .replace(/&([a-zA-Z]+);/g, (whole, name: string) => ENTITIES[name] ?? whole)
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => char(Number.parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, digits: string) => char(Number(digits)))
    .replace(/\\u\{([0-9a-f]+)\}/gi, (_, hex: string) => char(Number.parseInt(hex, 16)))
    .replace(/\\u([0-9a-f]{4})/gi, (_, hex: string) => char(Number.parseInt(hex, 16)))
    .replace(/\\x([0-9a-f]{2})/gi, (_, hex: string) => char(Number.parseInt(hex, 16)))
    .replace(/\\([0-9a-f]{2,6})/gi, (_, hex: string) => char(Number.parseInt(hex, 16)));
}

/** Collect `path:line  text` for every line of `source` holding a glyph the file may not use. */
function glyphLines(file: string, source: string): string[] {
  const banned = [...GLYPHS].filter((glyph) => !ALLOWED[file]?.includes(glyph));
  return source
    .split('\n')
    .filter((line) => banned.some((glyph) => decodeEscapes(line).includes(glyph)))
    .map((line) => `${file}  ${line.trim()}`);
}

describe('no text glyphs in rendered UI', () => {
  it('uses an <Icon /> instead of a text glyph', () => {
    const offenders = uiFiles().flatMap((file) =>
      glyphLines(file, stripComments(readFileSync(file, 'utf8'))),
    );
    expect(offenders).toEqual([]);
  });

  it('keeps glyphs out of the locale dictionaries', () => {
    const offenders = ['en', 'ja'].flatMap((locale) => {
      const file = `src/i18n/dictionaries/${locale}.json`;
      return glyphLines(file, readFileSync(file, 'utf8'));
    });
    expect(offenders).toEqual([]);
  });

  it.each([
    '<span>›</span>',
    '<span>&rsaquo;</span>',
    '<span>&times;</span>',
    '<span>&#8250;</span>',
    '<span>&#x203A;</span>',
    "{'\\u203a'}",
    "{'\\u{203a}'}",
    "{'\\u203aab'}",
    "{'\\xd7'}",
    `className="after:content-['\\203A']"`,
    `className="after:content-['\\\\203A']"`,
    '▸',
    '▾',
    '►',
    '❯',
  ])('catches %s', (line) => {
    expect(glyphLines('src/components/Some.tsx', line)).toHaveLength(1);
  });

  it.each([
    '1 · 2 — 3',
    "{'\\u2060'}",
    "before:content-['']",
    '/[\\u0080-\\uffff]{8}/',
    '&amp;',
  ])('leaves %s alone', (line) => {
    expect(glyphLines('src/components/Some.tsx', line)).toEqual([]);
  });

  it('lets a file use only the glyphs listed for it', () => {
    const heatmap = 'src/components/ActivityHeatmap/ActivityHeatmap.tsx';
    expect(glyphLines(heatmap, '‹ ›')).toEqual([]);
    expect(glyphLines(heatmap, '→')).toHaveLength(1);
    expect(glyphLines(heatmap, '×')).toHaveLength(1);
  });
});

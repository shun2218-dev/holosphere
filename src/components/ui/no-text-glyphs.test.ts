import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

/**
 * Guard for issues #231 and #234: UI symbols come from the shared `Icon` SVGs
 * (`arrow-right`, `check`, `caret-up`, …), never from raw text glyphs.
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
const GLYPHS = /[→←↑↓⟶⟵➡⬅✓✔☑▲▼△▽↗↘▶◀›‹»«×✕✖☰]/;
/** The dictionaries may also say 「‹ は前の日」 and "3× its usual pace". */
const DICTIONARY_GLYPHS = /[→←↑↓⟶⟵➡⬅✓✔☑▲▼△▽↗↘▶◀»«✕✖☰]/;
/** 「‹」 and 「›」 there mean the day before and after, and its caption quotes them as text. */
const TEXT_GLYPH_FILES = ['src/components/ActivityHeatmap/ActivityHeatmap.tsx'];
const UI_ROOTS = ['src/components', 'src/app'];

/** Every `.tsx` under `dir`, excluding tests and stories (fixtures may use anything). */
function tsxFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) {
      out.push(...tsxFiles(path));
    } else if (entry.endsWith('.tsx') && !/\.(test|stories)\.tsx$/.test(entry)) {
      out.push(path);
    }
  }
  return out;
}

/**
 * Strip `//` and block comments so the codebase's `input → output` comment idiom
 * doesn't trip the check. Crude but sufficient: it only has to be right about
 * comment *starts*, and no JSX text in this repo contains `//` or `/*`.
 */
function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
}

/** Collect `path:line  text` for every line of `source` holding a bare glyph. */
function glyphLines(file: string, source: string, glyphs = GLYPHS): string[] {
  return source
    .split('\n')
    .map((line, i) => (glyphs.test(line) ? `${file}:${i + 1}  ${line.trim()}` : null))
    .filter((hit): hit is string => hit !== null);
}

describe('no text glyphs in rendered UI', () => {
  it('uses an <Icon /> instead of a text glyph', () => {
    const offenders = UI_ROOTS.flatMap((root) =>
      tsxFiles(root)
        .filter((file) => !TEXT_GLYPH_FILES.includes(file))
        .flatMap((file) => glyphLines(file, stripComments(readFileSync(file, 'utf8')))),
    );
    expect(offenders).toEqual([]);
  });

  it('keeps glyphs out of the locale dictionaries', () => {
    const offenders = ['en', 'ja'].flatMap((locale) => {
      const file = `src/i18n/dictionaries/${locale}.json`;
      return glyphLines(file, readFileSync(file, 'utf8'), DICTIONARY_GLYPHS);
    });
    expect(offenders).toEqual([]);
  });
});

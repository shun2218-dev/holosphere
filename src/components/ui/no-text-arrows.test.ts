import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

/**
 * Guard for issue #231: link affordances use the shared `Icon` SVGs
 * (`arrow-right` / `arrow-left`), never raw text arrows.
 *
 * Why a lint-style test rather than a rendering one: the failure mode is a
 * *future* component reintroducing `<span aria-hidden>→</span>` because that is
 * the quickest thing to type. Text arrows render in whatever glyph the viewer's
 * font stack supplies, so their weight and baseline drift per platform and clash
 * with the surrounding line art — the same reason issue #191 replaced the
 * decorative emoji.
 *
 * Scope is everything that reaches the screen: JSX under `src/components` and
 * `src/app`, plus the locale dictionaries (a label is just as visible as a
 * glyph typed into a component, and `backToCatalog` really did carry a `←`).
 * Arrows inside *comments* are fine — `a → b` is this codebase's idiom for
 * "maps to" and appears in well over a hundred doc blocks.
 */

const ARROWS = /[→←↑↓⟶⟵➡⬅]/;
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

/** Collect `path:line  text` for every line of `source` holding an arrow. */
function arrowLines(file: string, source: string): string[] {
  return source
    .split('\n')
    .map((line, i) => (ARROWS.test(line) ? `${file}:${i + 1}  ${line.trim()}` : null))
    .filter((hit): hit is string => hit !== null);
}

describe('no text arrows in rendered UI', () => {
  it('uses <Icon name="arrow-right" /> instead of a text arrow', () => {
    const offenders = UI_ROOTS.flatMap((root) =>
      tsxFiles(root).flatMap((file) => arrowLines(file, stripComments(readFileSync(file, 'utf8')))),
    );
    expect(offenders).toEqual([]);
  });

  it('keeps arrows out of the locale dictionaries', () => {
    const offenders = ['en', 'ja'].flatMap((locale) => {
      const file = `src/i18n/dictionaries/${locale}.json`;
      return arrowLines(file, readFileSync(file, 'utf8'));
    });
    expect(offenders).toEqual([]);
  });
});

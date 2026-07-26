import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

/**
 * Guard for issue #233: `<Icon>` must be sized with its `size` prop, never with
 * `h-*`/`w-*` in `className`.
 *
 * A size utility passed through `className` is **silently dead**: `cn` is a plain
 * join with no `tailwind-merge`, so both the component's own size class and the
 * caller's land in the class attribute, and Tailwind's stylesheet order — not the
 * attribute order — decides. Every `className="h-6 w-6"` on an Icon rendered at
 * 1em instead, across the whole app, for the life of the component.
 *
 * The insidious part is that it fails *quietly*: nothing throws, the class is
 * present in the DOM, and `toHaveClass('h-6')` passes. Only a computed-size check
 * or a human eye catches it — hence this source-level guard.
 */

const UI_ROOTS = ['src/components', 'src/app'];

/** `<Icon … />` including a multi-line prop list; `[^>]` never crosses the tag. */
const ICON_TAG = /<Icon\b[^>]*\/?>/g;
/** A Tailwind width/height utility, with or without a responsive/state prefix. */
const SIZE_UTILITY = /(?:^|["'\s:])(?:h|w|size)-(?:\d|\[)/;

/** Every `.tsx` under `dir`. Tests and stories are included: the rule holds there too. */
function tsxFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) out.push(...tsxFiles(path));
    else if (entry.endsWith('.tsx')) out.push(path);
  }
  return out;
}

describe('Icon sizing', () => {
  it('is set with the `size` prop, never with h-/w- classes', () => {
    const offenders: string[] = [];
    for (const root of UI_ROOTS) {
      for (const file of tsxFiles(root)) {
        const source = readFileSync(file, 'utf8');
        for (const [tag] of source.matchAll(ICON_TAG)) {
          const className = tag.match(/className=(?:"([^"]*)"|\{`([^`]*)`\})/);
          const value = className?.[1] ?? className?.[2];
          if (value && SIZE_UTILITY.test(value)) {
            const line = source.slice(0, source.indexOf(tag)).split('\n').length;
            offenders.push(`${file}:${line}  ${tag.replace(/\s+/g, ' ')}`);
          }
        }
      }
    }
    expect(offenders).toEqual([]);
  });
});

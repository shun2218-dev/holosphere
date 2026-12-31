import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { stripComments, uiFiles } from './source-files';

/**
 * Icons are drawn once, in `Icon` (#526). A component that draws its own is missing
 * from the Storybook list, and its shape and line width drift from the rest.
 *
 * The list is per file: a second `<svg>` in one of these passes, so a review has to
 * look there. `src/og/root-card.tsx` draws one too, and isn't scanned: it is the logo in
 * the picture for link previews, which can't use the page's classes.
 */
const ALLOWED: Record<string, string> = {
  'src/components/ui/Icon.tsx': 'the icons',
  'src/components/ui/BrandLogo.tsx': 'the official YouTube and X logos, listed in UI/BrandLogo',
  'src/components/ui/Logo.tsx': 'the brand mark, listed in UI/Logo',
  'src/components/CollabEgo/CollabEgo.tsx': 'the lines and rings of a map of data',
  'src/components/CollabEntry/CollabEntry.tsx': 'the lines of a drawing in the background',
  'src/components/GameCategoryTrends/GameCategoryTrends.tsx': 'a chart',
};

const drawsSvg = (source: string) => /<svg\b/.test(stripComments(source));

describe('no icons drawn inside a component', () => {
  it('has <svg> only where the list says why', () => {
    const files = uiFiles().filter((file) => drawsSvg(readFileSync(file, 'utf8')));
    // Both ways, so a file that no longer draws one leaves the list.
    expect(files.toSorted()).toEqual(Object.keys(ALLOWED).toSorted());
  });

  it('reads the code, not the comments', () => {
    expect(drawsSvg('/** An `<svg>` from `Icon`. */\n// <svg>\n<Icon />')).toBe(false);
    expect(drawsSvg('const url = "https://x"; return <svg />;')).toBe(true);
  });
});

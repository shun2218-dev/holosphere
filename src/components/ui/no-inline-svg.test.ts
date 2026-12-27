import { readdirSync, readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

/**
 * Icons are drawn once, in `Icon` (#526). A component that draws its own is missing
 * from the Storybook list, and its shape and line width drift from the rest.
 */
const ALLOWED: Record<string, string> = {
  'src/components/ui/Icon.tsx': 'the icons',
  'src/components/ui/Logo.tsx': 'the brand mark, listed in UI/Logo',
  'src/components/CollabEgo/CollabEgo.tsx': 'the lines and rings of a map of data',
  'src/components/CollabEntry/CollabEntry.tsx': 'the lines of a drawing in the background',
  'src/components/GameCategoryTrends/GameCategoryTrends.tsx': 'a chart',
};

describe('no icons drawn inside a component', () => {
  it('has <svg> only where the list says why', () => {
    const files = ['src/components', 'src/app']
      .flatMap((root) =>
        readdirSync(root, { recursive: true, encoding: 'utf8' }).map((path) => `${root}/${path}`),
      )
      .filter((path) => path.endsWith('.tsx') && !/\.(test|stories)\.tsx$/.test(path))
      .filter((path) => /<svg\b/.test(readFileSync(path, 'utf8')));
    // Both ways, so a file that no longer draws one leaves the list.
    expect(files.toSorted()).toEqual(Object.keys(ALLOWED).toSorted());
  });
});

import { readdirSync } from 'node:fs';

/** For the tests that read the source: every `.tsx` that reaches the screen, but not tests or stories. */
export function uiFiles(): string[] {
  return ['src/components', 'src/app']
    .flatMap((root) =>
      readdirSync(root, { recursive: true, encoding: 'utf8' }).map((path) => `${root}/${path}`),
    )
    .filter((path) => path.endsWith('.tsx') && !/\.(test|stories)\.tsx$/.test(path));
}

/**
 * Strip `//` and block comments so the codebase's `input → output` comment idiom
 * doesn't trip a check. Crude but sufficient: it only has to be right about comment
 * *starts*. A `//` right after a colon is an address, not a comment.
 */
export function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(?<!:)\/\/.*$/gm, '');
}

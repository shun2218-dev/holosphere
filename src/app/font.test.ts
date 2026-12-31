import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/** The options a file passes to `next/font`, without whitespace. */
function fontOptions(file: string): string | undefined {
  const call = /IBM_Plex_Sans_JP\((\{[\s\S]*?\})\)/.exec(readFileSync(file, 'utf8'));
  return call?.[1].replace(/\s+/g, '');
}

describe('the site font', () => {
  it('is loaded with the same options in the layout, in Storybook and on the global error page', () => {
    const layout = fontOptions('src/app/[lang]/layout.tsx');
    expect(layout).toContain("variable:'--font-plex'");
    // Otherwise every page preloads some 200 files of it (#674).
    expect(layout).toContain('preload:false');
    expect(fontOptions('.storybook/preview.tsx')).toBe(layout);
    // It replaces the layout when the layout fails (#528).
    expect(fontOptions('src/app/global-error.tsx')).toBe(layout);
  });
});

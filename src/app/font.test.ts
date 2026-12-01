import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/** The options a file passes to `next/font`, without whitespace. */
function fontOptions(file: string): string | undefined {
  const call = /IBM_Plex_Sans_JP\((\{[\s\S]*?\})\)/.exec(readFileSync(file, 'utf8'));
  return call?.[1].replace(/\s+/g, '');
}

describe('the site font', () => {
  it('is loaded with the same options in the layout and in Storybook', () => {
    const layout = fontOptions('src/app/[lang]/layout.tsx');
    expect(layout).toContain("variable:'--font-plex'");
    expect(fontOptions('.storybook/preview.tsx')).toBe(layout);
  });
});

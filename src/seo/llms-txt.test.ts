import { describe, expect, it } from 'vitest';

import { buildLlmsTxt } from './llms-txt';

const BASE = 'https://holosphere.app';
const text = buildLlmsTxt(`${BASE}/`);

describe('buildLlmsTxt', () => {
  it('follows the llms.txt shape: a title, a summary, then sections', () => {
    const lines = text.split('\n');
    expect(lines[0]).toBe('# HoloSphere');
    expect(lines[2].startsWith('> ')).toBe(true);
    expect(text).toMatch(/^## Main sections$/m);
  });

  it('says the site is unofficial and where the data comes from', () => {
    expect(text).toContain('unofficial');
    expect(text).toContain('not affiliated with COVER Corporation');
    expect(text).toContain('非公式');
    expect(text).toContain('public YouTube data');
    expect(text).toContain('scheduled');
  });

  it('defines the main numbers, the collab count as events', () => {
    expect(text).toContain('**Views (再生数)**');
    expect(text).toContain('**Views gained');
    expect(text).toMatch(/\*\*Collabs[^\n]*the number of collab events, not videos/);
  });

  it('says how fresh the data is', () => {
    expect(text).toMatch(/^## How fresh the data is$/m);
  });

  it('links only to absolute URLs on the site, without a doubled slash', () => {
    const links = [...text.matchAll(/https?:\/\/[^\s)]+/g)].map(([url]) => url);
    expect(links.length).toBeGreaterThan(5);
    for (const url of links) {
      expect(url.startsWith(BASE)).toBe(true);
      expect(url.slice('https://'.length)).not.toContain('//');
    }
    expect(text).toContain(`${BASE}/en/music/songs`);
    expect(text).toContain(`${BASE}/ja/branches/jp`);
    expect(text).toContain(`${BASE}/sitemap.xml`);
  });
});

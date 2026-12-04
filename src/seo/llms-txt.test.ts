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

  it('quotes the notes the pages print, word for word', () => {
    expect(text).toContain('"再生数は{date}に更新" / "views updated {date}"');
  });

  it('links each section as one Markdown link to the English page, then the Japanese one', () => {
    const section = text.slice(text.indexOf('## Main sections'), text.indexOf('## Optional'));
    const lines = section.split('\n').filter((line) => line.startsWith('- '));
    expect(lines.length).toBeGreaterThanOrEqual(10);
    for (const line of lines) {
      expect(line).toMatch(/^- \[[^\]]+\]\(https:\/\/[^\s()]+\): .+ \(日本語: https:\/\/\S+\)$/);
      const [, en] = line.match(/\]\((\S+?)\)/) ?? [];
      expect(en).toMatch(/\/en(\/|$|\?)/);
    }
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

  it('says what the sitemap leaves out, rather than "every page"', () => {
    const line = text.split('\n').find((row) => row.includes('/sitemap.xml')) ?? '';
    expect(line).not.toMatch(/every page/i);
    expect(line).toContain('Pair pages and single tags are not in it.');
  });
});

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

/** The README is for newcomers: details belong in `docs/` (WORKFLOW_RULES.md §3.2, #552). */
const MAX_README_BYTES = 10 * 1024;

const DOCS = readdirSync('docs', { recursive: true, encoding: 'utf8' })
  .filter((file) => file.endsWith('.md'))
  .map((file) => path.join('docs', file));

/** Without code blocks and comments, where links and headings don't count. */
function textOf(markdown: string): string {
  return markdown
    .replace(/^([ >]*)(`{3,}|~{3,}).*\n(?:.*\n)*?\1\2[`~]* *$/gm, '')
    .replace(/<!--[\s\S]*?-->/g, ' ');
}

/** Relative targets of `[a](b "title")`, `[a](<b>)`, `[a]: b` and `<a href="b">`. */
function linksIn(markdown: string): string[] {
  const text = textOf(markdown).replace(/`[^`\n]*`/g, 'code');
  const found = text.matchAll(
    /(?:\]\(\s*|^ {0,3}\[[^\]\n]+\]:\s*)(?:<([^>\n]*)>|([^)\s]+))|<a\s[^>]*?href=["']([^"']*)/gm,
  );
  return [...found]
    .map(([, angled, plain, href]) => angled ?? plain ?? href)
    .filter((target) => !/^(?:[a-z]+:|\/\/)/i.test(target));
}

const linksOf = (file: string) => linksIn(readFileSync(file, 'utf8'));

/** The `#…` part GitHub gives each heading. */
function anchorsIn(markdown: string): Set<string> {
  const seen = new Map<string, number>();
  const anchors = new Set<string>();
  for (const [, heading] of textOf(markdown).matchAll(/^#{1,6} +(.+?)(?: +#+)? *$/gm)) {
    const slug = heading
      .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
      .toLowerCase()
      .replace(/[^\p{L}\p{M}\p{N}\p{Pc}\- ]/gu, '')
      .replaceAll(' ', '-');
    const count = seen.get(slug) ?? 0;
    seen.set(slug, count + 1);
    anchors.add(count === 0 ? slug : `${slug}-${count}`);
  }
  return anchors;
}

function isBroken(file: string, link: string): boolean {
  const [target, anchor] = link.split('#').map(decodeURIComponent);
  const resolved = target ? path.join(path.dirname(file), target) : file;
  if (!existsSync(resolved)) return true;
  return (
    Boolean(anchor) &&
    resolved.endsWith('.md') &&
    !anchorsIn(readFileSync(resolved, 'utf8')).has(anchor)
  );
}

describe('README and docs', () => {
  it('reads every kind of link, but not examples or comments', () => {
    const markdown = [
      '[a](a.md "Title") [b](<b c.md>) <a href="c.md">c</a> [d][ref]',
      '[ref]: d.md',
      '~~~md\n[x](x.md)\n# X\n~~~',
      '<!-- [y](y.md) -->',
      '## Closed ##',
    ].join('\n\n');
    expect(linksIn(markdown)).toEqual(['a.md', 'b c.md', 'c.md', 'd.md']);
    expect([...anchorsIn(markdown)]).toEqual(['closed']);
  });

  it('keeps the README within 10 KB', () => {
    expect(readFileSync('README.md').byteLength).toBeLessThanOrEqual(MAX_README_BYTES);
  });

  it('has a README line for every file and folder in docs/', () => {
    const linked = new Set(linksOf('README.md').map((link) => link.replace(/#.*|\/$/g, '')));
    const missing = readdirSync('docs')
      .filter((name) => !name.startsWith('.'))
      .map((name) => `docs/${name}`)
      .filter((entry) => !linked.has(entry));
    expect(missing).toEqual([]);
  });

  it.each(['README.md', ...DOCS])('has no broken relative links in %s', (file) => {
    expect(linksOf(file).filter((link) => isBroken(file, link))).toEqual([]);
  });
});

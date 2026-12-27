import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

/** The README is for newcomers: details belong in `docs/` (WORKFLOW_RULES.md §3.2, #552). */
const MAX_README_BYTES = 10 * 1024;

const DOCS = readdirSync('docs', { recursive: true, encoding: 'utf8' })
  .filter((file) => file.endsWith('.md'))
  .map((file) => path.join('docs', file));

/** Without code, where `[a](b)` and `# a` aren't links and headings. */
function textOf(file: string): string {
  return readFileSync(file, 'utf8').replace(/^( *(?:> ?)?)```[\s\S]*?^\1``` *$/gm, '');
}

function linksOf(file: string): string[] {
  const text = textOf(file).replace(/`[^`\n]*`/g, 'code');
  return [...text.matchAll(/\]\(([^)\s]+)\)/g)]
    .map(([, target]) => target)
    .filter((target) => !/^[a-z]+:/.test(target));
}

/** The `#…` part GitHub gives each heading. */
function anchorsOf(file: string): Set<string> {
  const seen = new Map<string, number>();
  const anchors = new Set<string>();
  for (const [, heading] of textOf(file).matchAll(/^#{1,6} +(.+?) *$/gm)) {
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
  return Boolean(anchor) && resolved.endsWith('.md') && !anchorsOf(resolved).has(anchor);
}

describe('README and docs', () => {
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

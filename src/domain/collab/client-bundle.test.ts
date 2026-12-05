import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * The collab-count rule (`collab-sessions.ts`) reads the tag pipeline's lists (the
 * synonym seed, the bracket stopwords) to tell an event hashtag from a game name.
 * Those lists belong on the server. This walks the value imports (not `import type`,
 * which is erased) from every `'use client'` file and checks none reaches them.
 */
const SRC = path.resolve(__dirname, '../..');
const SERVER_ONLY = [
  path.join(SRC, 'domain/collab/collab-sessions.ts'),
  path.join(SRC, 'ingestion/tags.ts'),
];

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return sourceFiles(full);
    return /\.tsx?$/.test(name) && !/\.(test|stories)\.tsx?$/.test(name) ? [full] : [];
  });
}

function resolve(from: string, specifier: string): string | null {
  let base: string;
  if (specifier.startsWith('@/')) base = path.join(SRC, specifier.slice(2));
  else if (specifier.startsWith('.')) base = path.resolve(path.dirname(from), specifier);
  else return null; // a package
  for (const candidate of [base, `${base}.ts`, `${base}.tsx`, path.join(base, 'index.ts')]) {
    if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
  }
  return null;
}

/** Value imports and re-exports; `import type` / `export type` are left out. */
const VALUE_IMPORT = /^(?:import|export)\s+(?!type\b)(?:[^'";]*?\sfrom\s+)?['"]([^'"]+)['"]/gm;

function valueImports(file: string): string[] {
  const text = readFileSync(file, 'utf-8');
  return [...text.matchAll(VALUE_IMPORT)]
    .map((match) => resolve(file, match[1]))
    .filter((resolved): resolved is string => resolved !== null);
}

/** The path from `entry` to a server-only module, or null. */
function pathToServerOnly(entry: string): string[] | null {
  const seen = new Set<string>([entry]);
  const queue: string[][] = [[entry]];
  while (queue.length > 0) {
    const trail = queue.shift() as string[];
    const file = trail[trail.length - 1];
    if (SERVER_ONLY.includes(file)) return trail;
    for (const next of valueImports(file)) {
      if (seen.has(next)) continue;
      seen.add(next);
      queue.push([...trail, next]);
    }
  }
  return null;
}

/** The directive, after any comments. */
const USE_CLIENT = /^(?:\s*(?:\/\/[^\n]*|\/\*[\s\S]*?\*\/))*\s*['"]use client['"]/;

describe('the client bundle', () => {
  const clientFiles = sourceFiles(SRC).filter((file) =>
    USE_CLIENT.test(readFileSync(file, 'utf-8')),
  );

  it('has client files to check, the collaboration graph among them', () => {
    expect(clientFiles).toContain(
      path.join(SRC, 'components/CollaborationGraph/CollaborationGraph.tsx'),
    );
  });

  it("never imports the collab-count rule or the tag pipeline's lists", () => {
    const reaching = clientFiles
      .map((file) => pathToServerOnly(file))
      .filter((trail): trail is string[] => trail !== null)
      .map((trail) => trail.map((file) => path.relative(SRC, file)).join(' → '));
    expect(reaching).toEqual([]);
  });
});

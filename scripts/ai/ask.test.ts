// @vitest-environment node
// Runs scripts/ai/ask.sh against a throwaway git repo, with `codex` and `agy`
// replaced by stubs on PATH, so no real AI is called (#311).
import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const ASK = path.join(import.meta.dirname, 'ask.sh');

// The stub answers like the tool would and runs $STUB_ACTION in the clone.
const CODEX_STUB = `#!/usr/bin/env bash
out=""
while [ $# -gt 0 ]; do
  if [ "$1" = -o ]; then out=$2; shift; fi
  shift
done
sh -c "\${STUB_ACTION:-:}"
echo "stub answer" >"$out"
`;
const AGY_STUB = `#!/usr/bin/env bash
sh -c "\${STUB_ACTION:-:}"
echo "stub answer"
`;

let root: string;
let repo: string;
let env: NodeJS.ProcessEnv;

function git(...args: string[]): string {
  const r = spawnSync('git', args, { cwd: repo, env, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout;
}

function write(rel: string, text: string): void {
  mkdirSync(path.dirname(path.join(repo, rel)), { recursive: true });
  writeFileSync(path.join(repo, rel), text);
}

function ask(tool: 'codex' | 'gemini', extra: Record<string, string>) {
  const out = path.join(root, 'out', 'answer.md');
  const r = spawnSync(
    'bash',
    [path.join(repo, 'scripts/ai/ask.sh'), tool, path.join(root, 'prompt.md'), out],
    {
      env: { ...env, ...extra },
      encoding: 'utf8',
    },
  );
  const patchFile = `${out}.patch`;
  return {
    status: r.status,
    stderr: r.stderr,
    patch: existsSync(patchFile) ? readFileSync(patchFile, 'utf8') : null,
  };
}

/** The paths a patch touches. */
function patched(patch: string | null): string[] {
  return [...(patch ?? '').matchAll(/^diff --git a\/(\S+) /gm)].map((m) => m[1]).sort();
}

beforeEach(() => {
  root = realpathSync(mkdtempSync(path.join(tmpdir(), 'ask-sh-test-')));
  repo = path.join(root, 'repo');
  const bin = path.join(root, 'bin');
  mkdirSync(repo);
  mkdirSync(bin);
  mkdirSync(path.join(root, 'tmp'));
  writeFileSync(path.join(bin, 'codex'), CODEX_STUB);
  writeFileSync(path.join(bin, 'agy'), AGY_STUB);
  chmodSync(path.join(bin, 'codex'), 0o755);
  chmodSync(path.join(bin, 'agy'), 0o755);
  writeFileSync(path.join(root, 'prompt.md'), 'task\n');
  env = {
    ...process.env,
    PATH: `${bin}:${process.env.PATH}`,
    TMPDIR: path.join(root, 'tmp'),
    GIT_CONFIG_GLOBAL: '/dev/null',
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_AUTHOR_NAME: 't',
    GIT_AUTHOR_EMAIL: 't@example.com',
    GIT_COMMITTER_NAME: 't',
    GIT_COMMITTER_EMAIL: 't@example.com',
  };
  for (const k of ['MODE', 'REV', 'BASE', 'INCLUDE', 'DIRTY', 'MODEL', 'EFFORT', 'STUB_ACTION']) {
    delete env[k];
  }
  git('init', '-q');
  mkdirSync(path.join(repo, 'scripts/ai'), { recursive: true });
  copyFileSync(ASK, path.join(repo, 'scripts/ai/ask.sh'));
  write('a.txt', 'a1\n');
  write('b.txt', 'b1\n');
  write('.gitignore', 'ignored/\n');
  git('add', '-A');
  git('commit', '-qm', 'init');
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

describe('ask.sh write mode patch', () => {
  it('holds only what the tool changed, not the DIRTY changes', () => {
    write('a.txt', 'a1\ndirty\n');
    const r = ask('codex', {
      MODE: 'write',
      DIRTY: '1',
      STUB_ACTION: 'echo tool >>b.txt; echo new >c.txt; echo more >>a.txt',
    });
    expect(r.status).toBe(0);
    expect(patched(r.patch)).toEqual(['a.txt', 'b.txt', 'c.txt']);
    // a.txt: only the tool's line, with the DIRTY line as context
    expect(r.patch).toContain(' dirty\n+more\n');
    expect(r.patch).not.toContain('+dirty');
  });

  it('leaves out INCLUDE files the tool did not change', () => {
    write('notes/todo.md', 'untracked\n');
    write('extra.md', 'untracked too\n');
    const r = ask('codex', {
      MODE: 'write',
      INCLUDE: 'notes extra.md',
      STUB_ACTION: 'echo edited >>extra.md',
    });
    expect(r.status).toBe(0);
    expect(patched(r.patch)).toEqual(['extra.md']);
    expect(r.patch).toContain(' untracked too\n+edited\n');
  });

  it('is empty when the tool changed nothing', () => {
    write('a.txt', 'a1\ndirty\n');
    const r = ask('gemini', { MODE: 'write', DIRTY: '1' });
    expect(r.status).toBe(0);
    expect(r.patch).toBe('');
  });

  it('still holds the change when the tool commits it', () => {
    const r = ask('codex', {
      MODE: 'write',
      STUB_ACTION: 'echo tool >>b.txt; git add b.txt; git commit -qm x',
    });
    expect(patched(r.patch)).toEqual(['b.txt']);
  });

  it('does not delete a file the tool only adds to .gitignore', () => {
    const r = ask('codex', { MODE: 'write', STUB_ACTION: 'echo b.txt >>.gitignore' });
    expect(r.status).toBe(0);
    expect(patched(r.patch)).toEqual(['.gitignore']);
  });

  it('still shows a file the tool deletes after ignoring it', () => {
    const r = ask('codex', {
      MODE: 'write',
      STUB_ACTION: 'echo b.txt >>.gitignore; rm b.txt',
    });
    expect(patched(r.patch)).toEqual(['.gitignore', 'b.txt']);
    expect(r.patch).toContain('deleted file mode');
  });

  it('keeps the edit to an ignored INCLUDE file', () => {
    write('ignored/conf.txt', 'c1\n');
    const r = ask('codex', {
      MODE: 'write',
      INCLUDE: 'ignored/conf.txt',
      STUB_ACTION: 'echo c2 >>ignored/conf.txt',
    });
    expect(r.status).toBe(0);
    expect(patched(r.patch)).toEqual(['ignored/conf.txt']);
    expect(r.patch).toContain(' c1\n+c2\n');
  });

  it('does not add an ignored INCLUDE file when the tool drops the ignore rule', () => {
    write('ignored/conf.txt', 'c1\n');
    const r = ask('codex', {
      MODE: 'write',
      INCLUDE: 'ignored',
      STUB_ACTION: ': >.gitignore',
    });
    expect(r.status).toBe(0);
    expect(patched(r.patch)).toEqual(['.gitignore']);
  });

  it('copies an INCLUDE folder the clone already has into it, not under it', () => {
    write('a-dir/new.md', 'untracked\n');
    write('a-dir/tracked.md', 'tracked\n');
    git('add', 'a-dir/tracked.md');
    git('commit', '-qm', 'dir');
    const r = ask('codex', {
      MODE: 'write',
      INCLUDE: 'a-dir',
      STUB_ACTION: 'test -f a-dir/new.md && test ! -e a-dir/a-dir && echo ok >>b.txt',
    });
    expect(patched(r.patch)).toEqual(['b.txt']);
  });
});

describe('ask.sh read mode check', () => {
  it('warns when the tool changes a file DIRTY had already changed', () => {
    write('a.txt', 'a1\ndirty\n');
    const r = ask('gemini', {
      DIRTY: '1',
      STUB_ACTION: "sed -i.bak 's/dirty/sed/' a.txt; rm a.txt.bak",
    });
    expect(r.status).toBe(0);
    expect(r.stderr).toContain('changed files in the clone during a read-only run');
    expect(r.stderr).toContain('a.txt');
  });

  it('warns when the tool writes an ignored file', () => {
    const r = ask('gemini', { STUB_ACTION: 'mkdir ignored && echo x >ignored/f' });
    expect(r.stderr).toContain('changed files in the clone during a read-only run');
  });

  it('warns when the tool stages a change DIRTY had already made', () => {
    write('a.txt', 'a1\ndirty\n');
    const r = ask('gemini', { DIRTY: '1', STUB_ACTION: 'git add a.txt' });
    expect(r.status).toBe(0);
    expect(r.stderr).toContain("changed the clone's index, HEAD or branches");
    expect(r.stderr).not.toContain('changed files');
  });

  it('warns when the tool moves HEAD onto a branch at the same commit', () => {
    const r = ask('gemini', {
      STUB_ACTION:
        'git checkout -q "$(git for-each-ref --format="%(refname:short)" refs/heads | head -1)"',
    });
    expect(r.status).toBe(0);
    expect(r.stderr).toContain("changed the clone's index, HEAD or branches");
  });

  it('stays quiet when the tool only reads', () => {
    write('a.txt', 'a1\ndirty\n');
    write('notes/todo.md', 'untracked\n');
    const r = ask('gemini', {
      DIRTY: '1',
      INCLUDE: 'notes',
      STUB_ACTION: 'cat a.txt notes/todo.md >/dev/null',
    });
    expect(r.status).toBe(0);
    expect(r.stderr).not.toContain('changed files');
  });
});

describe('ask.sh INCLUDE links', () => {
  it('refuses a path that goes through a symlink in the live tree', () => {
    const secret = path.join(root, 'secret');
    mkdirSync(secret);
    writeFileSync(path.join(secret, 'key'), 'k\n');
    symlinkSync(secret, path.join(repo, 'link'));
    const r = ask('codex', { INCLUDE: 'link/key' });
    expect(r.status).toBe(2);
    expect(r.stderr).toContain('INCLUDE refused');
  });

  it('refuses a path that goes through a symlink in the clone at REV', () => {
    const outside = path.join(root, 'outside');
    mkdirSync(outside);
    symlinkSync(outside, path.join(repo, 'd'));
    git('add', 'd');
    git('commit', '-qm', 'link');
    const rev = git('rev-parse', 'HEAD').trim();
    git('rm', '-q', 'd');
    write('d/tracked.md', 'x\n');
    git('add', 'd');
    git('commit', '-qm', 'dir');
    write('d/new.md', 'untracked\n');
    const r = ask('codex', { REV: rev, INCLUDE: 'd/new.md' });
    expect(r.status).toBe(2);
    expect(r.stderr).toContain('symlink in the clone');
    expect(readdirSync(outside)).toEqual([]);
  });

  it('copies a folder past a symlink at REV that the copy does not write', () => {
    write('docs/keep.md', 'x\n');
    symlinkSync('../a.txt', path.join(repo, 'docs/latest'));
    git('add', 'docs');
    git('commit', '-qm', 'link');
    const rev = git('rev-parse', 'HEAD').trim();
    git('rm', '-q', 'docs/latest');
    git('commit', '-qm', 'no link');
    write('docs/notes.md', 'untracked\n');
    const r = ask('codex', {
      REV: rev,
      MODE: 'write',
      INCLUDE: 'docs',
      STUB_ACTION: 'test -f docs/notes.md && echo ok >>b.txt',
    });
    expect(r.status).toBe(0);
    expect(patched(r.patch)).toEqual(['b.txt']);
  });

  it('refuses a folder whose file is a symlink in the clone at REV', () => {
    const outside = path.join(root, 'outside');
    writeFileSync(outside, 'outside\n');
    write('docs/keep.md', 'x\n');
    symlinkSync(outside, path.join(repo, 'docs/latest'));
    git('add', 'docs');
    git('commit', '-qm', 'link');
    const rev = git('rev-parse', 'HEAD').trim();
    git('rm', '-q', 'docs/latest');
    git('commit', '-qm', 'no link');
    write('docs/latest', 'a file now\n');
    const r = ask('codex', { REV: rev, INCLUDE: 'docs' });
    expect(r.status).toBe(2);
    expect(r.stderr).toContain('symlink in the clone');
    expect(readFileSync(outside, 'utf8')).toBe('outside\n');
  });

  it('refuses a file where the clone at REV has a folder', () => {
    write('notes/x.md', 'x\n');
    git('add', 'notes');
    git('commit', '-qm', 'folder');
    const rev = git('rev-parse', 'HEAD').trim();
    git('rm', '-rq', 'notes');
    git('commit', '-qm', 'no folder');
    write('notes', 'a file\n');
    const r = ask('codex', { REV: rev, INCLUDE: 'notes' });
    expect(r.status).toBe(2);
    expect(r.stderr).toContain('a file in one tree, a folder in the other');
  });

  it('refuses a missing path', () => {
    const r = ask('codex', { INCLUDE: 'nope.md' });
    expect(r.status).toBe(2);
  });

  it('accepts a leading ./ and repeated slashes', () => {
    write('notes/todo.md', 'untracked\n');
    const r = ask('codex', {
      MODE: 'write',
      INCLUDE: './notes//todo.md',
      STUB_ACTION: 'echo edited >>notes/todo.md',
    });
    expect(r.status).toBe(0);
    expect(patched(r.patch)).toEqual(['notes/todo.md']);
    expect(r.patch).toContain(' untracked\n+edited\n');
  });

  it('refuses INCLUDE paths that differ from .env* or .git only in case', () => {
    write('.env.local', 'SECRET=1\n');
    for (const inc of ['.ENV.local', 'sub/.Env.local', '.GIT/config', '.Git']) {
      const r = ask('codex', { INCLUDE: inc });
      expect(r.status, inc).toBe(2);
      expect(r.stderr, inc).toContain('INCLUDE refused');
    }
  });

  it('refuses a folder holding a .ENV file', () => {
    write('dir/.ENV.local', 'SECRET=1\n');
    expect(ask('codex', { INCLUDE: 'dir' }).status).toBe(2);
  });

  it('stops without a patch when the tool renames an ignored INCLUDE file', () => {
    write('ignored/x.local', 'c1\n');
    const r = ask('codex', {
      MODE: 'write',
      INCLUDE: 'ignored/x.local',
      STUB_ACTION: 'mv ignored/x.local ignored/y.local',
    });
    expect(r.status).toBe(4);
    expect(r.stderr).toContain('ignored/x.local');
    expect(r.patch).toBeNull();
  });

  it('stops without a patch when the tool deletes a file of an ignored INCLUDE folder', () => {
    write('ignored/x.local', 'c1\n');
    const r = ask('codex', {
      MODE: 'write',
      INCLUDE: 'ignored',
      STUB_ACTION: 'rm ignored/x.local',
    });
    expect(r.status).toBe(4);
    expect(r.patch).toBeNull();
  });

  it('still refuses .. after a leading ./', () => {
    const r = ask('codex', { INCLUDE: './../repo/a.txt' });
    expect(r.status).toBe(2);
    expect(r.stderr).toContain('INCLUDE refused');
  });
});

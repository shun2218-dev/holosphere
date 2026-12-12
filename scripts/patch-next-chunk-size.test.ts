// @vitest-environment node
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { PATCHED_SIZE, patchNext, patchSource } from './patch-next-chunk-size.mjs';

const original = (name = 'n') => `this.progressiveChunkSize=void 0===${name}?12800:${name},`;
const patched = (name = 'n') =>
  `this.progressiveChunkSize=void 0===${name}?${PATCHED_SIZE}:${name},`;
const runtime = (body: string) => `function nX(e,t,r,n){${body}this.status=10}`;

describe('patchSource', () => {
  it('raises the default when the original appears once', () => {
    const result = patchSource(runtime(original()));
    expect(result).toEqual({ status: 'patched', source: runtime(patched()) });
  });

  it('keeps whatever name the minifier gave the parameter', () => {
    const result = patchSource(runtime(original('$a')));
    expect(result).toEqual({ status: 'patched', source: runtime(patched('$a')) });
  });

  it('leaves an already patched source alone', () => {
    const source = runtime(patched());
    expect(patchSource(source)).toEqual({ status: 'already-patched', source });
  });

  it('is idempotent', () => {
    const once = patchSource(runtime(original()));
    if (once.status !== 'patched') throw new Error('expected a patch');
    expect(patchSource(once.source)).toEqual({ status: 'already-patched', source: once.source });
  });

  it('fails when the pattern is missing', () => {
    const result = patchSource(runtime('this.progressiveChunkSize=n,'));
    expect(result).toMatchObject({ status: 'error', reason: expect.stringContaining('found 0') });
  });

  it('fails when the pattern appears twice', () => {
    expect(patchSource(runtime(original() + original()))).toMatchObject({
      status: 'error',
      reason: expect.stringContaining('found 2'),
    });
    expect(patchSource(runtime(original() + patched()))).toMatchObject({
      status: 'error',
      reason: expect.stringContaining('found 2'),
    });
  });

  it('does not match a different parameter in the fallback', () => {
    expect(patchSource(runtime('this.progressiveChunkSize=void 0===n?12800:nn,'))).toMatchObject({
      status: 'error',
    });
  });
});

describe('patchNext', () => {
  let nextDir: string;
  let runtimeDir: string;

  beforeEach(() => {
    nextDir = mkdtempSync(path.join(tmpdir(), 'patch-next-chunk-size-'));
    runtimeDir = path.join(nextDir, 'dist/compiled/next-server');
    mkdirSync(runtimeDir, { recursive: true });
    writeFileSync(path.join(nextDir, 'package.json'), JSON.stringify({ version: '16.2.7' }));
  });

  afterEach(() => {
    rmSync(nextDir, { recursive: true, force: true });
  });

  const write = (name: string, body: string) => writeFileSync(path.join(runtimeDir, name), body);
  const read = (name: string) => readFileSync(path.join(runtimeDir, name), 'utf8');

  it('patches every app-page prod runtime and nothing else, then is a no-op', () => {
    write('app-page.runtime.prod.js', runtime(original()));
    write('app-page-turbo.runtime.prod.js', runtime(original('r')));
    write('app-page-turbo.runtime.dev.js', runtime(original()));
    write('pages.runtime.prod.js', runtime(original()));

    const first = patchNext(nextDir);
    expect(first.ok).toBe(true);
    expect(read('app-page.runtime.prod.js')).toBe(runtime(patched()));
    expect(read('app-page-turbo.runtime.prod.js')).toBe(runtime(patched('r')));
    expect(read('app-page-turbo.runtime.dev.js')).toBe(runtime(original()));
    expect(read('pages.runtime.prod.js')).toBe(runtime(original()));

    const second = patchNext(nextDir);
    expect(second.ok).toBe(true);
    expect(second.messages.every((m: string) => m.endsWith('already-patched'))).toBe(true);
    expect(read('app-page.runtime.prod.js')).toBe(runtime(patched()));
  });

  it('fails naming the file and the Next version, and writes nothing', () => {
    write('app-page.runtime.prod.js', runtime(original()));
    write('app-page-turbo.runtime.prod.js', runtime('this.progressiveChunkSize=n,'));

    const result = patchNext(nextDir);
    expect(result.ok).toBe(false);
    expect(result.messages).toHaveLength(1);
    expect(result.messages[0]).toContain('next@16.2.7');
    expect(result.messages[0]).toContain('app-page-turbo.runtime.prod.js');
    expect(result.messages[0]).toContain('found 0');
    expect(read('app-page.runtime.prod.js')).toBe(runtime(original()));
  });

  it('fails when there is no runtime to patch', () => {
    const result = patchNext(nextDir);
    expect(result.ok).toBe(false);
    expect(result.messages[0]).toContain('no app-page');
  });
});

#!/usr/bin/env node
/**
 * Raise React Fizz's default `progressiveChunkSize` inside Next's App Router runtimes
 * (issue #459). Runs from `postinstall` (and again before `npm run build`).
 *
 * Why
 * ---
 * React's Fizz renderer outlines a *completed* Suspense boundary (gives it an `S:n`
 * segment id and streams it as `<div hidden id="S:n">` plus a script that moves it in)
 * once the shell is larger than `progressiveChunkSize`, whose default is 12800 bytes:
 *   - default:  react-dom/cjs/react-dom-server.node.production.js `createRequestImpl`
 *               (`this.progressiveChunkSize = void 0 === progressiveChunkSize ? 12800 : …`)
 *   - outline:  same file, `renderNode`/`finishedTask` — a boundary over 500 bytes past the
 *               threshold gets `boundary.rootSegmentID = request.nextSegmentId++`
 *   - resume:   same file, `resumeRequest` restores `nextSegmentId` and
 *               `progressiveChunkSize` from the postponed state.
 * Next's HTML prerender (next/dist/server/app-render/app-render.js, the
 * `prerenderToReadableStream`/`resume` calls) passes no `progressiveChunkSize` and has no
 * option for it — 16.2.7 and 16.5.3 alike. The prerender saves `nextSegmentId` in the
 * postponed state *before* outlined boundaries take their ids, so the resume hands out the
 * same `S:n` ids again: the page's content shows up twice in the DOM, and without
 * JavaScript an outlined boundary (e.g. the nav on /ja/tags) stays `hidden`.
 * 16.5.3 no longer hands out the same ids, but without this patch the nav on most pages
 * is still outlined, so it stays `hidden` without JavaScript.
 *
 * Fix: make the default 1 MiB, so prerendered shells never cross the threshold. A
 * shell over 1 MiB would still hit the bug; no page is near that today (the largest
 * prerendered shells are tens of KB), and the e2e guard in streamed-segments.spec.ts
 * would catch it. The
 * value travels to the resume through the postponed state (look for
 * `"progressiveChunkSize":1048576` in `.next/server/app/**\/*.meta` after a build).
 *
 * Safety
 * ------
 * Each `next/dist/compiled/next-server/app-page*.runtime.prod.js` must contain the
 * original pattern or the patched one exactly once in total. Anything else (Next was
 * upgraded and the minified code changed) fails the install with the file and the Next
 * version, so an upgrade can't silently drop the fix. Re-running is a no-op.
 *
 * Dependency-free on purpose: it runs before anything else is usable.
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const ORIGINAL_SIZE = 12800;
export const PATCHED_SIZE = 1048576;

// `this.progressiveChunkSize=void 0===n?12800:n` — the minified parameter name may change.
const ANY = (size) =>
  new RegExp(`progressiveChunkSize=void 0===([A-Za-z_$][\\w$]*)\\?${size}:\\1(?![\\w$])`, 'g');

/**
 * Patch one runtime's source.
 * @param {string} source
 * @returns {{ status: 'patched' | 'already-patched', source: string } | { status: 'error', reason: string }}
 */
export function patchSource(source) {
  const original = source.match(ANY(ORIGINAL_SIZE)) ?? [];
  const patched = source.match(ANY(PATCHED_SIZE)) ?? [];
  const total = original.length + patched.length;
  if (total !== 1) {
    return {
      status: 'error',
      reason: `expected exactly 1 progressiveChunkSize default, found ${total} (${original.length} original, ${patched.length} patched)`,
    };
  }
  if (patched.length === 1) return { status: 'already-patched', source };
  const next = source.replace(
    ANY(ORIGINAL_SIZE),
    (_m, name) => `progressiveChunkSize=void 0===${name}?${PATCHED_SIZE}:${name}`,
  );
  return { status: 'patched', source: next };
}

/** @param {string} dir */
export function runtimeFiles(dir) {
  return readdirSync(dir)
    .filter((name) => /^app-page.*\.runtime\.prod\.js$/.test(name))
    .sort()
    .map((name) => path.join(dir, name));
}

/**
 * Patch every App Router production runtime under a `next` package directory.
 * @param {string} nextDir  the `node_modules/next` directory
 * @returns {{ ok: boolean, messages: string[] }}
 */
export function patchNext(nextDir) {
  let version = 'unknown';
  try {
    version = JSON.parse(readFileSync(path.join(nextDir, 'package.json'), 'utf8')).version;
  } catch {}
  const dir = path.join(nextDir, 'dist/compiled/next-server');
  const prefix = `[patch-next-chunk-size] next@${version}`;
  let files;
  try {
    files = runtimeFiles(dir);
  } catch (error) {
    return { ok: false, messages: [`${prefix}: cannot read ${dir}: ${error.message}`] };
  }
  if (files.length === 0) {
    return { ok: false, messages: [`${prefix}: no app-page*.runtime.prod.js in ${dir}`] };
  }
  // Check every file before writing any, so a failure leaves the install untouched.
  const results = files.map((file) => ({ file, result: patchSource(readFileSync(file, 'utf8')) }));
  const errors = results.filter(({ result }) => result.status === 'error');
  if (errors.length > 0) {
    return {
      ok: false,
      messages: errors.map(
        ({ file, result }) => `${prefix}: ${file}: ${result.reason}. See issue #459.`,
      ),
    };
  }
  const messages = [];
  for (const { file, result } of results) {
    if (result.status === 'patched') writeFileSync(file, result.source);
    messages.push(`${prefix}: ${path.basename(file)} ${result.status}`);
  }
  return { ok: true, messages };
}

function main() {
  const require = createRequire(import.meta.url);
  const nextDir = path.dirname(require.resolve('next/package.json'));
  const { ok, messages } = patchNext(nextDir);
  for (const message of messages) (ok ? console.log : console.error)(message);
  if (!ok) process.exit(1);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main();
}

#!/usr/bin/env node
/**
 * The verdict of the `verify` job (issue #672), the one check that `main` and `develop`
 * require. Reads the `needs` context as JSON from NEEDS and exits 1 unless
 * - `gate` succeeded, and
 * - every other job succeeded, or `gate` said to skip and every other job was skipped.
 */
import path from 'node:path';
import { pathToFileURL } from 'node:url';

/**
 * @param {Record<string, { result: string, outputs?: Record<string, string> }>} needs
 * @returns {{ passed: boolean, skipped: boolean }}
 */
export function verdict(needs) {
  const { gate, ...tests } = needs;
  const results = Object.values(tests).map(({ result }) => result);
  if (gate?.result !== 'success' || results.length === 0) return { passed: false, skipped: false };
  const skipped = gate.outputs?.skip === 'true';
  const expected = skipped ? 'skipped' : 'success';
  return { passed: results.every((result) => result === expected), skipped };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const needs = JSON.parse(process.env.NEEDS ?? '{}');
  for (const [job, { result }] of Object.entries(needs)) console.log(`${job}: ${result}`);
  const { passed, skipped } = verdict(needs);
  console.log(
    passed ? (skipped ? 'Passed: already verified.' : 'Passed: every job ran.') : 'Failed.',
  );
  process.exit(passed ? 0 : 1);
}

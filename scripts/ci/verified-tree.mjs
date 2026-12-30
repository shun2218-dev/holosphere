#!/usr/bin/env node
/**
 * Has CI already passed on exactly these files (issue #672)?
 *
 * Merging a PR, or bringing a release back into `develop`, usually gives a commit with the
 * same files as the one CI just passed. When every CI job passes, `verify` uploads an
 * artifact named after the commit's git tree, which changes with any file. This script
 * looks that artifact up and writes `skip=true` or `skip=false` to GITHUB_OUTPUT.
 *
 * An artifact counts only when it comes from a successful run of `ci.yml` on a branch of
 * this repository, so a PR from a fork can't mark anything as passed. Anything unclear (an
 * API error, a missing field, a re-run by hand) means `skip=false`: every test runs.
 *
 * Usage: node scripts/ci/verified-tree.mjs   (needs `git`, `gh` and GH_TOKEN)
 */
import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const CI_WORKFLOW = '.github/workflows/ci.yml';

/** @param {string} tree */
export function artifactName(tree) {
  return `verified-${tree}`;
}

/**
 * @param {{ name?: string, expired?: boolean, workflow_run?: { id?: number } | null }} artifact
 * @param {string} tree
 */
export function isCandidate(artifact, tree) {
  return (
    artifact.name === artifactName(tree) &&
    artifact.expired === false &&
    typeof artifact.workflow_run?.id === 'number'
  );
}

/**
 * @param {{ path?: string, conclusion?: string | null, head_repository?: { full_name?: string } | null }} run
 * @param {string} repo `owner/name`
 */
export function isTrustedRun(run, repo) {
  return (
    run.path === CI_WORKFLOW &&
    run.conclusion === 'success' &&
    run.head_repository?.full_name === repo
  );
}

/**
 * The id of a run that passed on these files, or null.
 * @param {{ tree: string, repo: string, attempt: number, api: (path: string) => any }} input
 * @returns {number | null}
 */
export function findVerifiedRun({ tree, repo, attempt, api }) {
  // Someone who re-runs CI by hand wants the tests to run.
  if (attempt > 1 || !/^[0-9a-f]{40,64}$/.test(tree)) return null;
  const { artifacts } = api(
    `repos/${repo}/actions/artifacts?name=${artifactName(tree)}&per_page=20`,
  );
  for (const artifact of artifacts) {
    if (!isCandidate(artifact, tree)) continue;
    const { id } = artifact.workflow_run;
    if (isTrustedRun(api(`repos/${repo}/actions/runs/${id}`), repo)) return id;
  }
  return null;
}

/** @param {string} command @param {string[]} args */
function run(command, args) {
  return execFileSync(command, args, { encoding: 'utf8' }).trim();
}

function main() {
  const repo = process.env.GITHUB_REPOSITORY ?? '';
  let tree = '';
  let verified = null;
  try {
    tree = run('git', ['rev-parse', 'HEAD^{tree}']);
    verified = findVerifiedRun({
      tree,
      repo,
      attempt: Number(process.env.GITHUB_RUN_ATTEMPT ?? 1),
      api: (url) => JSON.parse(run('gh', ['api', url])),
    });
  } catch (error) {
    console.log(`Couldn't look up earlier runs, so every test runs: ${error}`);
  }
  console.log(
    verified
      ? `The same files passed in https://github.com/${repo}/actions/runs/${verified}: nothing to test.`
      : `No earlier pass for the tree ${tree}: every test runs.`,
  );
  if (process.env.GITHUB_OUTPUT) {
    appendFileSync(process.env.GITHUB_OUTPUT, `skip=${verified !== null}\ntree=${tree}\n`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main();
}

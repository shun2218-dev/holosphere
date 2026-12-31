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
 * this repository, so a PR from a fork can't mark anything as passed, and only when that
 * run's commit had the same `ci.yml` and `scripts/ci/` as this one: a change to how CI
 * tests, or names its record, makes older records worthless. Anything unclear (an
 * API error, a missing field, a re-run by hand) means `skip=false`: every test runs.
 *
 * Usage: node scripts/ci/verified-tree.mjs   (needs `git`, `gh` and GH_TOKEN)
 */
import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const CI_WORKFLOW = '.github/workflows/ci.yml';
const CI_SCRIPTS = 'scripts/ci';
/** What decides which tests run and what a record says. */
export const CI_FILES = [CI_WORKFLOW, CI_SCRIPTS];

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
 * Did the run's commit have the same CI files as this one?
 * @param {string | undefined} sha the run's commit
 * @param {Record<string, string>} ciFiles path → git object id, in this commit
 * @param {string} repo
 * @param {(path: string) => any} api
 */
export function hasSameCi(sha, ciFiles, repo, api) {
  if (!sha) return false;
  return CI_FILES.every((file) => {
    // A folder's listing has the git object id of each file and folder in it.
    const entries = api(`repos/${repo}/contents/${path.posix.dirname(file)}?ref=${sha}`);
    const id = entries.find((/** @type {{ path?: string }} */ entry) => entry.path === file)?.sha;
    return typeof id === 'string' && id === ciFiles[file];
  });
}

/**
 * The id of a run that passed on these files, or null.
 * @param {{ tree: string, ciFiles: Record<string, string>, repo: string, attempt: number, api: (path: string) => any }} input
 * @returns {number | null}
 */
export function findVerifiedRun({ tree, ciFiles, repo, attempt, api }) {
  // Someone who re-runs CI by hand wants the tests to run.
  if (attempt > 1 || !/^[0-9a-f]{40,64}$/.test(tree)) return null;
  const { artifacts } = api(
    `repos/${repo}/actions/artifacts?name=${artifactName(tree)}&per_page=5`,
  );
  for (const artifact of artifacts) {
    if (!isCandidate(artifact, tree)) continue;
    const { id } = artifact.workflow_run;
    const run = api(`repos/${repo}/actions/runs/${id}`);
    if (isTrustedRun(run, repo) && hasSameCi(run.head_sha, ciFiles, repo, api)) return id;
  }
  return null;
}

/**
 * At most 16 calls of 15 seconds, so a slow API can't use up the job's five minutes:
 * then the job would fail instead of letting every test run.
 * @param {string} command @param {string[]} args
 */
function run(command, args) {
  return execFileSync(command, args, { encoding: 'utf8', timeout: 15_000 }).trim();
}

function main() {
  const repo = process.env.GITHUB_REPOSITORY ?? '';
  let tree = '';
  let verified = null;
  try {
    tree = run('git', ['rev-parse', 'HEAD^{tree}']);
    verified = findVerifiedRun({
      tree,
      ciFiles: Object.fromEntries(
        CI_FILES.map((file) => [file, run('git', ['rev-parse', `HEAD:${file}`])]),
      ),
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

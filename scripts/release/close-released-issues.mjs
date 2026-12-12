#!/usr/bin/env node
/**
 * Close the issues that a release shipped (issue #464).
 *
 * Why
 * ---
 * The default branch is `main`, so a PR merged into `develop` with "Closes #n" does not
 * close #n. This script runs when a GitHub Release is published (see
 * .github/workflows/close-released-issues.yml): it collects the PRs merged between the
 * previous tag and this one, reads the closing keywords in each PR's title and body, and
 * closes the issues that are still open, with a comment linking the PR and the release.
 *
 * Usage
 * -----
 *   node scripts/release/close-released-issues.mjs --tag vX.Y.Z [--previous vA.B.C] [--dry-run]
 *
 * Needs `git` (with the tags fetched) and an authenticated `gh`. The repository comes from
 * --repo, then GITHUB_REPOSITORY, then `gh repo view`.
 *
 * Only merge commits ("Merge pull request #N from …") count, because this repository
 * merges PRs with merge commits. A squash-merged PR would be missed.
 */
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const TAG_PATTERN = /^v(\d+)\.(\d+)\.(\d+)$/;

/**
 * Parse a release tag like `v1.27.0`.
 * @param {string} tag
 * @returns {[number, number, number] | null}
 */
export function parseTag(tag) {
  const match = TAG_PATTERN.exec(tag);
  return match ? [Number(match[1]), Number(match[2]), Number(match[3])] : null;
}

/**
 * The highest `vX.Y.Z` tag below `tag`, by version order (not by date).
 * @param {string[]} tags
 * @param {string} tag
 * @returns {string | null}
 */
export function previousTag(tags, tag) {
  const current = parseTag(tag);
  if (!current) return null;
  /** @type {{ tag: string, version: [number, number, number] }[]} */
  const lower = [];
  for (const candidate of tags) {
    const version = parseTag(candidate);
    if (version && compareVersions(version, current) < 0) lower.push({ tag: candidate, version });
  }
  lower.sort((a, b) => compareVersions(b.version, a.version));
  return lower[0]?.tag ?? null;
}

/**
 * @param {[number, number, number]} a
 * @param {[number, number, number]} b
 */
function compareVersions(a, b) {
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] - b[i];
  return 0;
}

/**
 * PR numbers from merge-commit subjects ("Merge pull request #N from owner/branch").
 * Other merges (e.g. "Merge remote-tracking branch …") are ignored. Duplicates are dropped.
 * @param {string[]} subjects
 * @returns {number[]}
 */
export function mergedPrNumbers(subjects) {
  const numbers = new Set();
  for (const subject of subjects) {
    const match = /^Merge pull request #(\d+) from /.exec(subject);
    if (match) numbers.add(Number(match[1]));
  }
  return [...numbers];
}

// A GitHub closing keyword, then `#n` or `owner/repo#n`. The lookbehind keeps it from
// matching inside a word ("prefixes #3"); the lookahead keeps `#12abc` from reading as #12.
const CLOSING_PATTERN =
  /(?<![\w-])(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)\s*:?\s+(?:([\w.-]+\/[\w.-]+))?#(\d+)(?![\w-])/gi;

/**
 * Issue numbers that `text` closes in `repo` ("owner/name"), using GitHub's closing
 * keywords. References to another repository, and mentions without a keyword
 * ("Part of #1", "Refs #2", "#3"), are not closed. Sorted, without duplicates.
 * @param {string} text
 * @param {string} repo
 * @returns {number[]}
 */
export function closingIssueNumbers(text, repo) {
  const numbers = new Set();
  for (const match of text.matchAll(CLOSING_PATTERN)) {
    const [, otherRepo, number] = match;
    if (otherRepo && otherRepo.toLowerCase() !== repo.toLowerCase()) continue;
    numbers.add(Number(number));
  }
  return [...numbers].sort((a, b) => a - b);
}

/**
 * Map each issue to the PRs that close it.
 * @param {{ number: number, title: string, body: string | null }[]} prs
 * @param {string} repo
 * @returns {Map<number, number[]>}
 */
export function issuesToClose(prs, repo) {
  /** @type {Map<number, number[]>} */
  const byIssue = new Map();
  for (const pr of prs) {
    for (const issue of closingIssueNumbers(`${pr.title}\n${pr.body ?? ''}`, repo)) {
      if (issue === pr.number) continue;
      const list = byIssue.get(issue) ?? [];
      if (!list.includes(pr.number)) list.push(pr.number);
      byIssue.set(issue, list);
    }
  }
  return new Map([...byIssue].sort(([a], [b]) => a - b));
}

/**
 * @param {string} repo
 * @param {string} tag
 */
export function releaseUrl(repo, tag) {
  return `https://github.com/${repo}/releases/tag/${tag}`;
}

/**
 * The comment left on a closed issue.
 * @param {string} tag
 * @param {number[]} prs
 * @param {string} url
 */
export function closeComment(tag, prs, url) {
  const refs = prs.map((n) => `#${n}`).join(', ');
  return `${tag} でリリースされたので閉じます（${refs}）。\n${url}`;
}

/**
 * @param {string[]} argv
 * @returns {{ tag: string, previous: string | null, dryRun: boolean, repo: string | null }}
 */
export function parseArgs(argv) {
  /** @type {{ tag: string, previous: string | null, dryRun: boolean, repo: string | null }} */
  const args = { tag: '', previous: null, dryRun: false, repo: null };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const value = () => {
      const next = argv[++i];
      if (next === undefined || next.startsWith('--')) throw new Error(`${arg} needs a value`);
      return next;
    };
    if (arg === '--tag') args.tag = value();
    else if (arg === '--previous') args.previous = value();
    else if (arg === '--repo') args.repo = value();
    else if (arg === '--dry-run') args.dryRun = true;
    else throw new Error(`unknown argument: ${arg}`);
  }
  if (!parseTag(args.tag)) throw new Error('--tag vX.Y.Z is required');
  if (args.previous !== null && !parseTag(args.previous)) {
    throw new Error('--previous must look like vX.Y.Z');
  }
  if (args.repo !== null && !/^[\w.-]+\/[\w.-]+$/.test(args.repo)) {
    throw new Error('--repo must look like owner/name');
  }
  return args;
}

/** @param {string} command @param {string[]} args */
function run(command, args) {
  return execFileSync(command, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
}

/** @param {string} endpoint */
function ghApi(endpoint) {
  return JSON.parse(run('gh', ['api', endpoint]));
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const repo =
    args.repo ??
    process.env.GITHUB_REPOSITORY ??
    run('gh', ['repo', 'view', '--json', 'nameWithOwner', '--jq', '.nameWithOwner']).trim();

  const tags = run('git', ['tag', '--list', 'v*']).split('\n').filter(Boolean);
  if (!tags.includes(args.tag)) throw new Error(`tag ${args.tag} not found (fetch the tags?)`);
  const previous = args.previous ?? previousTag(tags, args.tag);
  if (!previous) throw new Error(`no tag before ${args.tag}; pass --previous`);
  if (!tags.includes(previous)) throw new Error(`tag ${previous} not found`);

  const subjects = run('git', ['log', '--merges', '--format=%s', `${previous}..${args.tag}`])
    .split('\n')
    .filter(Boolean);
  const prNumbers = mergedPrNumbers(subjects);
  console.log(`${repo} ${previous}..${args.tag}: ${prNumbers.length} merged PR(s)`);

  const prs = prNumbers.map((number) => {
    const pr = ghApi(`repos/${repo}/pulls/${number}`);
    return { number, title: pr.title ?? '', body: pr.body ?? null };
  });
  const targets = issuesToClose(prs, repo);
  const url = releaseUrl(repo, args.tag);

  let closed = 0;
  for (const [number, closers] of targets) {
    const issue = ghApi(`repos/${repo}/issues/${number}`);
    const label = `#${number} (${issue.title}) ← ${closers.map((n) => `#${n}`).join(', ')}`;
    if (issue.pull_request) {
      console.log(`skip ${label}: is a pull request`);
      continue;
    }
    if (issue.state !== 'open') {
      console.log(`skip ${label}: already ${issue.state}`);
      continue;
    }
    if (args.dryRun) {
      console.log(`would close ${label}`);
      continue;
    }
    run('gh', [
      'issue',
      'close',
      String(number),
      '--repo',
      repo,
      '--reason',
      'completed',
      '--comment',
      closeComment(args.tag, closers, url),
    ]);
    console.log(`closed ${label}`);
    closed++;
  }
  const verb = args.dryRun ? 'dry run, closed nothing' : `closed ${closed}`;
  console.log(`${targets.size} referenced issue(s); ${verb}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    main();
  } catch (error) {
    console.error(`close-released-issues: ${error instanceof Error ? error.message : error}`);
    process.exit(1);
  }
}

#!/usr/bin/env node
/**
 * Close the issues that a release shipped (issue #464).
 *
 * Why
 * ---
 * The default branch is `main`, so a PR merged into `develop` with "Closes #n" does not
 * close #n. This script runs when a GitHub Release is published (see
 * .github/workflows/close-released-issues.yml): it collects the PRs merged between the
 * previous published release and this one, reads the closing keywords in each PR's title
 * and body, and closes the issues that are still open, with a comment linking the PR and
 * the release.
 *
 * Usage
 * -----
 *   node scripts/release/close-released-issues.mjs --tag vX.Y.Z [--previous vA.B.C] [--dry-run]
 *
 * Needs `git` (with the tags fetched) and an authenticated `gh`. The repository comes from
 * --repo, then GITHUB_REPOSITORY, then `gh repo view`.
 *
 * Only merge commits ("Merge pull request #N from …") count, because this repository
 * merges PRs with merge commits. A squash-merged PR would be missed. A PR is trusted only
 * when GitHub says it is merged by that very commit (`merge_commit_sha`), so a
 * hand-written merge subject cannot close anything. Closing (not a dry run) also needs a
 * published, non-draft release for the tag. A PR reverted in the same range (a
 * 'Revert "Merge pull request #N …"' commit, or a merged "Revert …" PR whose body says
 * "Reverts #N") is skipped. Closing keywords count only at the start of a line; see
 * closingIssueNumbers.
 *
 * One issue or PR that cannot be read is logged and skipped; the run goes on, and exits
 * non-zero at the end only when an unexpected API error happened.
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
 * @param {[number, number, number]} a
 * @param {[number, number, number]} b
 */
function compareVersions(a, b) {
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] - b[i];
  return 0;
}

/**
 * @typedef {{ tag_name: string, draft: boolean, prerelease: boolean }} Release
 */

/**
 * The previous published release before `tag`, by version order (not by date). Drafts never
 * count; prereleases count only when the current release is a prerelease too. A tag that
 * is not `vX.Y.Z` is ignored.
 * @param {Release[]} releases
 * @param {string} tag
 * @returns {string | null}
 */
export function previousRelease(releases, tag) {
  const current = parseTag(tag);
  if (!current) return null;
  const currentIsPrerelease = releases.some((r) => r.tag_name === tag && r.prerelease);
  /** @type {{ tag: string, version: [number, number, number] }[]} */
  const lower = [];
  for (const release of releases) {
    if (release.draft) continue;
    if (release.prerelease && !currentIsPrerelease) continue;
    const version = parseTag(release.tag_name);
    if (version && compareVersions(version, current) < 0) {
      lower.push({ tag: release.tag_name, version });
    }
  }
  lower.sort((a, b) => compareVersions(b.version, a.version));
  return lower[0]?.tag ?? null;
}

/**
 * Whether `tag` has a published (non-draft) release.
 * @param {Release[]} releases
 * @param {string} tag
 */
export function isPublished(releases, tag) {
  return releases.some((r) => r.tag_name === tag && !r.draft);
}

/**
 * @typedef {{ number: number, shas: string[] }} MergedPr
 */

/**
 * PR merge commits from `git log --format='%H%x09%s'` lines
 * ("<sha>\tMerge pull request #N from owner/branch"), grouped by PR number in the order
 * first seen. Every commit that names a PR is kept, so a forged or repeated subject cannot
 * hide the real merge. Other merges ("Merge remote-tracking branch …") are ignored.
 * @param {string[]} lines
 * @returns {MergedPr[]}
 */
export function mergeCommits(lines) {
  /** @type {Map<number, MergedPr>} */
  const byPr = new Map();
  for (const line of lines) {
    const tab = line.indexOf('\t');
    if (tab < 0) continue;
    const sha = line.slice(0, tab).trim();
    const match = /^Merge pull request #(\d+) from /.exec(line.slice(tab + 1));
    if (!match || !sha) continue;
    const number = Number(match[1]);
    const entry = byPr.get(number) ?? { number, shas: [] };
    if (!entry.shas.includes(sha)) entry.shas.push(sha);
    byPr.set(number, entry);
  }
  return [...byPr.values()];
}

/**
 * Whether GitHub's PR record matches one of the merge commits found in the range: the PR
 * is merged and GitHub's `merge_commit_sha` is one of `shas`.
 * @param {{ merged?: boolean, merge_commit_sha?: string | null }} pr
 * @param {string[]} shas
 * @returns {{ ok: true } | { ok: false, reason: string }}
 */
export function verifyMergedPr(pr, shas) {
  if (pr.merged !== true) return { ok: false, reason: 'not merged on GitHub' };
  if (pr.merge_commit_sha && shas.includes(pr.merge_commit_sha)) return { ok: true };
  return {
    ok: false,
    reason: `merged by ${pr.merge_commit_sha ?? 'unknown'}, not by ${shas.join(', ')}`,
  };
}

// A GitHub closing keyword and its reference (`#n` or `owner/repo#n`).
const KEYWORD_REF = String.raw`(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)\s*:?\s+(?:([\w.-]+\/[\w.-]+))?#(\d+)(?![\w-])`;
// The line must start with one: at most 3 spaces, then an optional list marker.
const LINE_START = new RegExp(String.raw`^ {0,3}(?:[-*+]\s+|\d+[.)]\s+)?${KEYWORD_REF}`, 'i');
// More keywords right after it on the same line: "Closes #1, fixes #2".
const CHAINED = new RegExp(String.raw`^\s*[,;]?\s*(?:and\s+)?${KEYWORD_REF}`, 'i');
// A fence opener or closer, also right after a list marker ("- ```bash").
const FENCE = /^ {0,3}(?:[-*+]\s+|\d+[.)]\s+)?(`{3,}|~{3,})/;

/**
 * Issue numbers that `text` closes in `repo` ("owner/name").
 *
 * Deliberately simpler than GitHub: a closing keyword counts only when it **starts a
 * line** (at most 3 spaces of indentation and an optional list marker), and further
 * keywords may follow it on that line ("Closes #1, fixes #2"). Lines inside a fenced code
 * block, lines indented 4+ spaces or with a tab, quoted lines and HTML comments never
 * count, nor do references to another repository or mentions without a keyword ("Part of
 * #1", "Refs #2"). Our PR bodies always put `Closes #n` on its own line, so this is
 * enough, and a keyword shown in prose ("Use `Closes #123`") cannot close anything.
 * Sorted, without duplicates.
 * @param {string} text
 * @param {string} repo
 * @returns {number[]}
 */
export function closingIssueNumbers(text, repo) {
  const numbers = new Set();
  /** @param {string | undefined} otherRepo @param {string} number */
  const add = (otherRepo, number) => {
    if (otherRepo && otherRepo.toLowerCase() !== repo.toLowerCase()) return;
    numbers.add(Number(number));
  };
  /** @type {string | null} */
  let fence = null;
  for (const line of text.replace(/<!--[\s\S]*?-->/g, ' ').split(/\r?\n/)) {
    const marker = FENCE.exec(line);
    if (fence) {
      if (marker && marker[1][0] === fence[0] && marker[1].length >= fence.length) fence = null;
      continue;
    }
    if (marker) {
      fence = marker[1];
      continue;
    }
    let rest = line;
    for (let match = LINE_START.exec(rest); match; match = CHAINED.exec(rest)) {
      add(match[1], match[2]);
      rest = rest.slice(match[0].length);
    }
  }
  return [...numbers].sort((a, b) => a - b);
}

/**
 * PR numbers that a commit in the range reverts, from commit subjects
 * ('Revert "Merge pull request #N from …"').
 * @param {string[]} subjects
 * @returns {number[]}
 */
export function revertedBySubject(subjects) {
  const numbers = new Set();
  for (const subject of subjects) {
    const match = /^Revert "Merge pull request #(\d+) /.exec(subject);
    if (match) numbers.add(Number(match[1]));
  }
  return [...numbers].sort((a, b) => a - b);
}

/**
 * PR numbers that a revert PR reverts: its title starts with "Revert" and its body names
 * the PR ("Reverts owner/repo#N", as GitHub's revert button writes, or "Reverts #N").
 * @param {{ title: string, body: string | null }} pr
 * @param {string} repo
 * @returns {number[]}
 */
export function revertedByPr(pr, repo) {
  if (!/^revert\b/i.test(pr.title)) return [];
  const numbers = new Set();
  for (const match of (pr.body ?? '').matchAll(/\breverts?\s+(?:([\w.-]+\/[\w.-]+))?#(\d+)\b/gi)) {
    if (match[1] && match[1].toLowerCase() !== repo.toLowerCase()) continue;
    numbers.add(Number(match[2]));
  }
  return [...numbers].sort((a, b) => a - b);
}

/**
 * Map each issue to the PRs that close it. Title and body are read separately, so a
 * keyword at the end of the title never pairs with a number at the start of the body.
 * @param {{ number: number, title: string, body: string | null }[]} prs
 * @param {string} repo
 * @returns {Map<number, number[]>}
 */
export function issuesToClose(prs, repo) {
  /** @type {Map<number, number[]>} */
  const byIssue = new Map();
  for (const pr of prs) {
    const issues = new Set([
      ...closingIssueNumbers(pr.title, repo),
      ...closingIssueNumbers(pr.body ?? '', repo),
    ]);
    for (const issue of [...issues].sort((a, b) => a - b)) {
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

/** An error from the GitHub API, with the HTTP status when `gh` reported one. */
export class ApiError extends Error {
  /** @param {string} message @param {number | null} status */
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

/**
 * A missing (404) or deleted (410) number is expected — someone typed a wrong number —
 * so it is skipped quietly. Anything else is unexpected and fails the run at the end.
 * @param {unknown} error
 */
export function isMissing(error) {
  return error instanceof ApiError && (error.status === 404 || error.status === 410);
}

/**
 * @typedef {{
 *   merged?: boolean,
 *   merge_commit_sha?: string | null,
 *   title?: string,
 *   body?: string | null,
 * }} PullRecord
 * @typedef {{ title?: string, state?: string, pull_request?: unknown }} IssueRecord
 * @typedef {{
 *   getPr: (number: number) => PullRecord,
 *   getIssue: (number: number) => IssueRecord,
 *   closeIssue: (number: number, comment: string) => void,
 *   log: (line: string) => void,
 * }} Deps
 */

/**
 * The whole run, with GitHub behind `deps` so it can be tested. Never throws for one PR or
 * issue: each failure is logged and skipped.
 * `revertedBy` lists the PRs that a revert commit in the range names (revertedBySubject).
 * @param {{
 *   repo: string,
 *   tag: string,
 *   commits: MergedPr[],
 *   revertedBy?: number[],
 *   dryRun: boolean,
 * }} input
 * @param {Deps} deps
 * @returns {{ closed: number[], wouldClose: number[], unexpectedErrors: number }}
 */
export function closeReleasedIssues({ repo, tag, commits, revertedBy = [], dryRun }, deps) {
  let unexpectedErrors = 0;
  /** @param {string} what @param {unknown} error */
  const failed = (what, error) => {
    const message = error instanceof Error ? error.message : String(error);
    if (isMissing(error)) {
      deps.log(`skip ${what}: not found`);
    } else {
      deps.log(`error ${what}: ${message}`);
      unexpectedErrors++;
    }
  };

  /** @type {{ number: number, title: string, body: string | null }[]} */
  const prs = [];
  for (const commit of commits) {
    let pr;
    try {
      pr = deps.getPr(commit.number);
    } catch (error) {
      failed(`PR #${commit.number}`, error);
      continue;
    }
    const verdict = verifyMergedPr(pr, commit.shas);
    if (!verdict.ok) {
      deps.log(`skip PR #${commit.number}: ${verdict.reason}`);
      continue;
    }
    prs.push({ number: commit.number, title: pr.title ?? '', body: pr.body ?? null });
  }

  // A PR reverted in the same range did not ship.
  /** @type {Map<number, string>} */
  const reverted = new Map(revertedBy.map((n) => [n, 'a revert commit']));
  for (const pr of prs) {
    for (const n of revertedByPr(pr, repo))
      if (!reverted.has(n)) reverted.set(n, `PR #${pr.number}`);
  }
  const shipped = prs.filter((pr) => {
    const by = reverted.get(pr.number);
    if (by) deps.log(`skip PR #${pr.number}: reverted by ${by}`);
    return !by;
  });

  const url = releaseUrl(repo, tag);
  /** @type {number[]} */
  const closed = [];
  /** @type {number[]} */
  const wouldClose = [];
  for (const [number, closers] of issuesToClose(shipped, repo)) {
    const by = closers.map((n) => `#${n}`).join(', ');
    try {
      const issue = deps.getIssue(number);
      const label = `#${number} (${issue.title ?? ''}) ← ${by}`;
      if (issue.pull_request) {
        deps.log(`skip ${label}: is a pull request`);
      } else if (issue.state !== 'open') {
        deps.log(`skip ${label}: already ${issue.state}`);
      } else if (dryRun) {
        deps.log(`would close ${label}`);
        wouldClose.push(number);
      } else {
        deps.closeIssue(number, closeComment(tag, closers, url));
        deps.log(`closed ${label}`);
        closed.push(number);
      }
    } catch (error) {
      failed(`#${number} ← ${by}`, error);
    }
  }
  return { closed, wouldClose, unexpectedErrors };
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
  try {
    return execFileSync(command, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (error) {
    const stderr = String(/** @type {{ stderr?: unknown }} */ (error).stderr ?? '').trim();
    const status = /\(HTTP (\d{3})\)/.exec(stderr);
    throw new ApiError(
      `${command} ${args[0]} failed: ${stderr || String(error)}`,
      status ? Number(status[1]) : null,
    );
  }
}

/** @param {string} endpoint */
function ghApi(endpoint) {
  return JSON.parse(run('gh', ['api', endpoint]));
}

/** @param {string} repo @returns {Release[]} */
function listReleases(repo) {
  return run('gh', [
    'api',
    '--paginate',
    `repos/${repo}/releases?per_page=100`,
    '--jq',
    '.[] | {tag_name, draft, prerelease}',
  ])
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line));
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const repo =
    args.repo ??
    process.env.GITHUB_REPOSITORY ??
    run('gh', ['repo', 'view', '--json', 'nameWithOwner', '--jq', '.nameWithOwner']).trim();

  const tags = run('git', ['tag', '--list', 'v*']).split('\n').filter(Boolean);
  if (!tags.includes(args.tag)) throw new Error(`tag ${args.tag} not found (fetch the tags?)`);
  const releases = listReleases(repo);
  if (!args.dryRun && !isPublished(releases, args.tag)) {
    throw new Error(`${args.tag} has no published release; closing needs one (try --dry-run)`);
  }
  const previous = args.previous ?? previousRelease(releases, args.tag);
  if (!previous) throw new Error(`no published release before ${args.tag}; pass --previous`);
  if (!tags.includes(previous)) throw new Error(`tag ${previous} not found`);

  // Every commit, not only merges: a revert commit is an ordinary commit. A non-merge
  // commit with a forged "Merge pull request" subject fails verifyMergedPr.
  const lines = run('git', ['log', '--format=%H%x09%s', `${previous}..${args.tag}`]).split('\n');
  const commits = mergeCommits(lines);
  const revertedBy = revertedBySubject(lines.map((line) => line.slice(line.indexOf('\t') + 1)));
  console.log(`${repo} ${previous}..${args.tag}: ${commits.length} merged PR(s)`);

  const result = closeReleasedIssues(
    { repo, tag: args.tag, commits, revertedBy, dryRun: args.dryRun },
    {
      getPr: (number) => ghApi(`repos/${repo}/pulls/${number}`),
      getIssue: (number) => ghApi(`repos/${repo}/issues/${number}`),
      closeIssue: (number, comment) => {
        run('gh', [
          'issue',
          'close',
          String(number),
          '--repo',
          repo,
          '--reason',
          'completed',
          '--comment',
          comment,
        ]);
      },
      log: (line) => console.log(line),
    },
  );
  const done = args.dryRun
    ? `dry run: would close ${result.wouldClose.length}, closed nothing`
    : `closed ${result.closed.length}`;
  console.log(`${done}; ${result.unexpectedErrors} unexpected error(s)`);
  if (result.unexpectedErrors > 0) process.exit(1);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    main();
  } catch (error) {
    console.error(`close-released-issues: ${error instanceof Error ? error.message : error}`);
    process.exit(1);
  }
}

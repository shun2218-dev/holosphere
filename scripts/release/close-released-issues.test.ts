// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  ApiError,
  closeComment,
  closeReleasedIssues,
  closingIssueNumbers,
  isPublished,
  issuesToClose,
  mergeCommits,
  parseArgs,
  previousRelease,
  releaseUrl,
  revertedByPr,
  revertedBySubject,
  verifyMergedPr,
} from './close-released-issues.mjs';

const REPO = 'shun2218-dev/holosphere';

describe('closingIssueNumbers', () => {
  it('reads every closing keyword form', () => {
    const text = [
      'close #1',
      'closes #2',
      'closed #3',
      'fix #4',
      'fixes #5',
      'fixed #6',
      'resolve #7',
      'resolves #8',
      'resolved #9',
    ].join('\n');
    expect(closingIssueNumbers(text, REPO)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });

  it('ignores case and accepts a colon', () => {
    expect(closingIssueNumbers('CLOSES #10\nFixes: #11\nResolved: #12', REPO)).toEqual([
      10, 11, 12,
    ]);
  });

  it('reads several references in one text and drops duplicates', () => {
    expect(closingIssueNumbers('Closes #5, closes #3. Also fixes #5.', REPO)).toEqual([3, 5]);
  });

  it('does not close mentions without a keyword', () => {
    expect(closingIssueNumbers('Part of #287\nRefs #100\nSee #4 and #5', REPO)).toEqual([]);
  });

  it('only reads the issue right after the keyword', () => {
    expect(closingIssueNumbers('Closes #1, #2', REPO)).toEqual([1]);
  });

  it('accepts this repository written out, in any case', () => {
    expect(
      closingIssueNumbers(
        'Fixes shun2218-dev/holosphere#20, closes Shun2218-Dev/HoloSphere#21',
        REPO,
      ),
    ).toEqual([20, 21]);
  });

  it('does not close issues in another repository', () => {
    expect(
      closingIssueNumbers('Fixes vercel/next.js#123\ncloses other/holosphere#9', REPO),
    ).toEqual([]);
  });

  it('does not match keywords inside words or numbers followed by letters', () => {
    expect(closingIssueNumbers('prefixes #3\nunresolved #4\ncloses #12abc', REPO)).toEqual([]);
  });

  it('needs whitespace between the keyword and the reference', () => {
    expect(closingIssueNumbers('closes#7', REPO)).toEqual([]);
  });

  it('ignores inline code spans', () => {
    expect(closingIssueNumbers('Use `Closes #123` in the body. ``fixes #4``', REPO)).toEqual([]);
  });

  it('ignores fenced code blocks, with backticks or tildes', () => {
    const text = [
      'Closes #1',
      '```bash',
      'gh pr create --body "Closes #123"',
      '```',
      '~~~',
      'fixes #5',
      '~~~',
      'Fixes #2',
    ].join('\n');
    expect(closingIssueNumbers(text, REPO)).toEqual([1, 2]);
  });

  it('keeps ignoring an unclosed fence to the end', () => {
    expect(closingIssueNumbers('Closes #1\n```\nCloses #2', REPO)).toEqual([1]);
  });

  it('ignores quoted lines and HTML comments', () => {
    const text = '> Closes #8\n  > fixes #9\n<!-- Closes #10 -->\nResolves #11';
    expect(closingIssueNumbers(text, REPO)).toEqual([11]);
  });
});

describe('closingIssueNumbers: only at the start of a line', () => {
  it('reads a keyword after up to 3 spaces and an optional list marker', () => {
    const text = ['Closes #1', '   fixes #2', '- Resolves #3', '* closes #4', '1. Fixes #5'].join(
      '\n',
    );
    expect(closingIssueNumbers(text, REPO)).toEqual([1, 2, 3, 4, 5]);
  });

  it('ignores a keyword in the middle of a line', () => {
    expect(closingIssueNumbers('This PR closes #1\nSee also: fixes #2', REPO)).toEqual([]);
  });

  it('ignores any line indented 4+ spaces or with a tab, whatever comes before', () => {
    const text = [
      'Closes #1',
      '',
      '    fixes #124',
      'Some text',
      '    Closes #3',
      '\tresolves #125',
    ].join('\n');
    expect(closingIssueNumbers(text, REPO)).toEqual([1]);
  });

  it('ignores an indented line right under a heading (Codex case)', () => {
    expect(closingIssueNumbers('## How to link\n    Closes #123', REPO)).toEqual([]);
  });

  it('treats a fence after a list marker as a fence (Codex case)', () => {
    const text = [
      '- ```bash',
      '  Closes #123',
      '  ```',
      'Closes #1',
      '* ~~~',
      'fixes #5',
      '~~~',
    ].join('\n');
    expect(closingIssueNumbers(text, REPO)).toEqual([1]);
  });

  it('ignores a keyword shown inside inline code at the start of a line', () => {
    expect(closingIssueNumbers('`Closes #123` closes the issue on merge', REPO)).toEqual([]);
  });
});

describe('reverts', () => {
  it('reads PRs reverted by a revert commit', () => {
    expect(
      revertedBySubject([
        'Revert "Merge pull request #458 from shun2218-dev/feature/x"',
        'Merge pull request #460 from shun2218-dev/fix/y',
        'Revert "fix: something"',
      ]),
    ).toEqual([458]);
  });

  it('reads PRs reverted by a revert PR', () => {
    expect(
      revertedByPr(
        { title: 'Revert "feat: footer"', body: 'Reverts shun2218-dev/holosphere#458' },
        REPO,
      ),
    ).toEqual([458]);
    expect(
      revertedByPr({ title: 'Revert footer', body: 'Reverts #12\nReverts a/b#13' }, REPO),
    ).toEqual([12]);
    expect(revertedByPr({ title: 'fix: footer', body: 'Reverts #458' }, REPO)).toEqual([]);
  });
});

describe('mergeCommits', () => {
  it('groups every merge commit by PR and skips other merges', () => {
    expect(
      mergeCommits([
        'aaa\tMerge pull request #461 from shun2218-dev/release/v1.27.0',
        "bbb\tMerge remote-tracking branch 'origin/develop' into feature/x",
        'ccc\tMerge pull request #458 from shun2218-dev/feature/aio-summary-footer',
        'ddd\tMerge pull request #461 from someone/forged',
        'aaa\tMerge pull request #461 from shun2218-dev/release/v1.27.0',
        'eee\tfix: Merge pull request #1 from somewhere',
        '',
      ]),
    ).toEqual([
      { number: 461, shas: ['aaa', 'ddd'] },
      { number: 458, shas: ['ccc'] },
    ]);
  });
});

describe('verifyMergedPr', () => {
  it('trusts a merged PR whose merge commit is one of the commits', () => {
    expect(verifyMergedPr({ merged: true, merge_commit_sha: 'real' }, ['forged', 'real'])).toEqual({
      ok: true,
    });
  });

  it('does not trust an unmerged PR', () => {
    expect(verifyMergedPr({ merged: false, merge_commit_sha: 'real' }, ['real'])).toMatchObject({
      ok: false,
      reason: 'not merged on GitHub',
    });
  });

  it('does not trust a PR merged by another commit', () => {
    const result = verifyMergedPr({ merged: true, merge_commit_sha: 'other' }, ['a', 'b']);
    expect(result).toMatchObject({ ok: false, reason: 'merged by other, not by a, b' });
  });

  it('does not trust a PR without a merge commit', () => {
    expect(verifyMergedPr({ merged: true, merge_commit_sha: null }, ['a'])).toMatchObject({
      ok: false,
    });
  });
});

describe('isPublished', () => {
  const releases = [
    { tag_name: 'v1.27.0', draft: false, prerelease: false },
    { tag_name: 'v1.28.0', draft: true, prerelease: false },
    { tag_name: 'v1.28.1', draft: false, prerelease: true },
  ];

  it('needs a non-draft release for the tag', () => {
    expect(isPublished(releases, 'v1.27.0')).toBe(true);
    expect(isPublished(releases, 'v1.28.1')).toBe(true);
    expect(isPublished(releases, 'v1.28.0')).toBe(false);
    expect(isPublished(releases, 'v1.29.0')).toBe(false);
  });
});

describe('issuesToClose', () => {
  it('maps issues to the PRs that close them, sorted by issue', () => {
    const result = issuesToClose(
      [
        { number: 460, title: 'fix: chunk size', body: 'Closes #459\n\nPart of #287' },
        { number: 458, title: 'feat: footer (closes #445)', body: 'Closes #445\nFixes #459' },
        { number: 456, title: 'fix', body: null },
      ],
      REPO,
    );
    expect([...result]).toEqual([
      [445, [458]],
      [459, [460, 458]],
    ]);
  });

  it('reads the title and the body separately', () => {
    const result = issuesToClose([{ number: 9, title: 'docs: how to close', body: '#5' }], REPO);
    expect([...result]).toEqual([]);
    const titleOnly = issuesToClose([{ number: 9, title: 'Fixes', body: '#5 is broken' }], REPO);
    expect([...titleOnly]).toEqual([]);
  });

  it('never lists a PR as closing itself', () => {
    expect([...issuesToClose([{ number: 7, title: 'x', body: 'closes #7' }], REPO)]).toEqual([]);
  });
});

describe('previousRelease', () => {
  const release = (tag_name: string, draft = false, prerelease = false) => ({
    tag_name,
    draft,
    prerelease,
  });
  const releases = [
    release('v1.27.0'),
    release('v1.26.1', true),
    release('v1.26.0', false, true),
    release('v1.25.0'),
    release('v1.10.0'),
    release('v1.9.0'),
    release('latest'),
  ];

  it('picks the highest lower published release, skipping drafts and prereleases', () => {
    expect(previousRelease(releases, 'v1.27.0')).toBe('v1.25.0');
  });

  it('orders by version, not alphabetically', () => {
    expect(previousRelease(releases, 'v1.25.0')).toBe('v1.10.0');
  });

  it('counts prereleases when the current release is a prerelease', () => {
    const withPre = [release('v1.28.0', false, true), ...releases];
    expect(previousRelease(withPre, 'v1.28.0')).toBe('v1.27.0');
    expect(previousRelease(withPre, 'v1.27.0')).toBe('v1.25.0');
    const afterPre = [release('v1.27.1', false, true), release('v1.27.0', false, true)];
    expect(previousRelease(afterPre, 'v1.27.1')).toBe('v1.27.0');
  });

  it('works for a tag that has no release yet', () => {
    expect(previousRelease(releases, 'v1.30.0')).toBe('v1.27.0');
  });

  it('returns null for the first release or a malformed tag', () => {
    expect(previousRelease(releases, 'v1.9.0')).toBeNull();
    expect(previousRelease(releases, 'latest')).toBeNull();
  });
});

describe('closeComment', () => {
  it('names the release and the PRs and links the release', () => {
    const url = releaseUrl(REPO, 'v1.27.0');
    expect(url).toBe('https://github.com/shun2218-dev/holosphere/releases/tag/v1.27.0');
    expect(closeComment('v1.27.0', [460, 458], url)).toBe(
      `v1.27.0 でリリースされたので閉じます（#460, #458）。\n${url}`,
    );
  });
});

describe('closeReleasedIssues', () => {
  type Pr = { merged: boolean; merge_commit_sha: string; title: string; body: string };
  type Issue = { title: string; state: string; pull_request?: unknown };

  function setup(prs: Record<number, Pr | Error>, issues: Record<number, Issue | Error>) {
    const log: string[] = [];
    const closedWith: [number, string][] = [];
    const deps = {
      getPr: (n: number) => {
        const pr = prs[n];
        if (!pr) throw new ApiError('gh api failed: Not Found (HTTP 404)', 404);
        if (pr instanceof Error) throw pr;
        return pr;
      },
      getIssue: (n: number) => {
        const issue = issues[n];
        if (!issue) throw new ApiError('gh api failed: Not Found (HTTP 404)', 404);
        if (issue instanceof Error) throw issue;
        return issue;
      },
      closeIssue: (n: number, comment: string) => {
        closedWith.push([n, comment]);
      },
      log: (line: string) => {
        log.push(line);
      },
    };
    return { deps, log, closedWith };
  }
  const commit = (number: number) => ({ number, shas: [`m${number}`] });
  const pr = (number: number, body: string): Pr => ({
    merged: true,
    merge_commit_sha: `m${number}`,
    title: `PR ${number}`,
    body,
  });

  it('closes open issues, skips PRs, closed and missing numbers, and goes on after errors', () => {
    const { deps, log, closedWith } = setup(
      {
        10: pr(10, 'Closes #1\nCloses #2\nCloses #3\nCloses #4\nCloses #5\nCloses #11'),
        12: new ApiError('gh api failed: Server Error (HTTP 502)', 502),
        13: { ...pr(13, 'Closes #6'), merge_commit_sha: 'elsewhere' },
      },
      {
        1: { title: 'open one', state: 'open' },
        2: { title: 'done', state: 'closed' },
        // 3 does not exist
        4: new ApiError('gh api failed: Server Error (HTTP 500)', 500),
        5: { title: 'open two', state: 'open' },
        6: { title: 'not shipped', state: 'open' },
        11: { title: 'a PR', state: 'open', pull_request: {} },
      },
    );
    const result = closeReleasedIssues(
      { repo: REPO, tag: 'v1.27.0', commits: [10, 12, 13].map(commit), dryRun: false },
      deps,
    );
    expect(result).toEqual({ closed: [1, 5], wouldClose: [], unexpectedErrors: 2 });
    expect(closedWith).toEqual([
      [1, closeComment('v1.27.0', [10], releaseUrl(REPO, 'v1.27.0'))],
      [5, closeComment('v1.27.0', [10], releaseUrl(REPO, 'v1.27.0'))],
    ]);
    expect(log).toEqual([
      expect.stringMatching(/^error PR #12: .*HTTP 502/),
      'skip PR #13: merged by elsewhere, not by m13',
      'closed #1 (open one) ← #10',
      'skip #2 (done) ← #10: already closed',
      'skip #3 ← #10: not found',
      expect.stringMatching(/^error #4 ← #10: .*HTTP 500/),
      'closed #5 (open two) ← #10',
      'skip #11 (a PR) ← #10: is a pull request',
    ]);
  });

  it('closes nothing on a dry run', () => {
    const { deps, log, closedWith } = setup(
      { 10: pr(10, 'Fixes #1') },
      { 1: { title: 'open', state: 'open' } },
    );
    const result = closeReleasedIssues(
      { repo: REPO, tag: 'v1.27.0', commits: [commit(10)], dryRun: true },
      deps,
    );
    expect(result).toEqual({ closed: [], wouldClose: [1], unexpectedErrors: 0 });
    expect(closedWith).toEqual([]);
    expect(log).toEqual(['would close #1 (open) ← #10']);
  });

  it('ships a PR when any of its merge commits is the real one', () => {
    const { deps, log } = setup(
      { 10: pr(10, 'Fixes #1') },
      { 1: { title: 'open', state: 'open' } },
    );
    const result = closeReleasedIssues(
      {
        repo: REPO,
        tag: 'v1.27.0',
        commits: [{ number: 10, shas: ['forged', 'm10'] }],
        dryRun: true,
      },
      deps,
    );
    expect(result.wouldClose).toEqual([1]);
    expect(log).toEqual(['would close #1 (open) ← #10']);
  });

  it('skips a PR reverted by a revert commit or a revert PR in the range (Codex case)', () => {
    const { deps, log } = setup(
      {
        10: pr(10, 'Fixes #1'),
        11: pr(11, 'Fixes #2'),
        12: { ...pr(12, 'Reverts shun2218-dev/holosphere#11'), title: 'Revert "PR 11"' },
        13: pr(13, 'Fixes #3'),
      },
      {
        1: { title: 'one', state: 'open' },
        2: { title: 'two', state: 'open' },
        3: { title: 'three', state: 'open' },
      },
    );
    const result = closeReleasedIssues(
      {
        repo: REPO,
        tag: 'v1.27.0',
        commits: [10, 11, 12, 13].map(commit),
        revertedBy: [10],
        dryRun: true,
      },
      deps,
    );
    expect(result.wouldClose).toEqual([3]);
    expect(log).toEqual([
      'skip PR #10: reverted by a revert commit',
      'skip PR #11: reverted by PR #12',
      'would close #3 (three) ← #13',
    ]);
  });

  it('counts a missing PR as skipped, not as an error', () => {
    const { deps, log } = setup({}, {});
    const result = closeReleasedIssues(
      { repo: REPO, tag: 'v1.27.0', commits: [commit(99)], dryRun: false },
      deps,
    );
    expect(result.unexpectedErrors).toBe(0);
    expect(log).toEqual(['skip PR #99: not found']);
  });
});

describe('parseArgs', () => {
  it('reads the flags', () => {
    expect(parseArgs(['--tag', 'v1.27.0', '--previous', 'v1.26.0', '--dry-run'])).toEqual({
      tag: 'v1.27.0',
      previous: 'v1.26.0',
      dryRun: true,
      repo: null,
    });
  });

  it('requires a well-formed tag', () => {
    expect(() => parseArgs([])).toThrow('--tag');
    expect(() => parseArgs(['--tag', 'main'])).toThrow('--tag');
    expect(() => parseArgs(['--tag', '--dry-run'])).toThrow('needs a value');
    expect(() => parseArgs(['--tag', 'v1.0.0', '--previous', 'HEAD'])).toThrow('--previous');
    expect(() => parseArgs(['--tag', 'v1.0.0', '--repo', 'x; rm'])).toThrow('--repo');
    expect(() => parseArgs(['--tag', 'v1.0.0', '--force'])).toThrow('unknown');
  });
});

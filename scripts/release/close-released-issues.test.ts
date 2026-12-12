// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  closeComment,
  closingIssueNumbers,
  issuesToClose,
  mergedPrNumbers,
  parseArgs,
  previousTag,
  releaseUrl,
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
});

describe('mergedPrNumbers', () => {
  it('reads PR merge commits and skips other merges', () => {
    expect(
      mergedPrNumbers([
        'Merge pull request #461 from shun2218-dev/release/v1.27.0',
        "Merge remote-tracking branch 'origin/develop' into feature/x",
        'Merge pull request #458 from shun2218-dev/feature/aio-summary-footer',
        'Merge pull request #461 from shun2218-dev/release/v1.27.0',
        'fix: Merge pull request #1 from somewhere',
      ]),
    ).toEqual([461, 458]);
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

  it('never lists a PR as closing itself', () => {
    expect([...issuesToClose([{ number: 7, title: 'x', body: 'closes #7' }], REPO)]).toEqual([]);
  });
});

describe('previousTag', () => {
  const tags = ['v1.9.0', 'v1.10.0', 'v1.26.0', 'v1.27.0', 'v1.26.1', 'latest', 'v2.0.0'];

  it('picks the highest lower version, not the alphabetically previous one', () => {
    expect(previousTag(tags, 'v1.27.0')).toBe('v1.26.1');
    expect(previousTag(tags, 'v1.26.0')).toBe('v1.10.0');
  });

  it('returns null for the first tag or a malformed one', () => {
    expect(previousTag(tags, 'v1.9.0')).toBeNull();
    expect(previousTag(tags, 'latest')).toBeNull();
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

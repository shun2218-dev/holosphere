// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { verdict } from './all-passed.mjs';
import { artifactName, CI_FILES, findVerifiedRun } from './verified-tree.mjs';

const REPO = 'shun2218-dev/holosphere';
const TREE = 'a'.repeat(40);
const RUN = {
  path: '.github/workflows/ci.yml',
  conclusion: 'success',
  head_repository: { full_name: REPO },
  head_sha: 'c'.repeat(40),
};
const [YML, SCRIPTS] = CI_FILES;
const CI = { [YML]: 'yml1', [SCRIPTS]: 'dir1' };
/** The API's listing of the folder and commit in `url`; only the run's commit is known. */
const listing = (url: string, files: Record<string, string>) => {
  const [, folder, ref] = /\/contents\/(.+)\?ref=(.+)$/.exec(url) ?? [];
  if (ref !== RUN.head_sha) throw new Error(`asked for another commit: ${url}`);
  return Object.entries({ 'scripts/other': 'x', ...files })
    .filter(([path]) => path.slice(0, path.lastIndexOf('/')) === folder)
    .map(([path, sha]) => ({ path, sha }));
};
const ARTIFACT = { name: artifactName(TREE), expired: false, workflow_run: { id: 7 } };

const find = (artifact: object, run: object, attempt = 1, tree = TREE, theirs = CI) =>
  findVerifiedRun({
    tree,
    ciFiles: CI,
    repo: REPO,
    attempt,
    api: (url: string) => {
      if (url.includes('/contents/')) return listing(url, theirs);
      return url.includes('/artifacts?') ? { artifacts: [artifact] } : run;
    },
  });

describe('findVerifiedRun', () => {
  it('finds a passed run on the same files', () => {
    expect(find(ARTIFACT, RUN)).toBe(7);
  });

  it.each([
    ['a fork', { ...RUN, head_repository: { full_name: 'someone/holosphere' } }],
    ['a deleted fork', { ...RUN, head_repository: null }],
    ['another workflow', { ...RUN, path: '.github/workflows/other.yml' }],
    ['a failed run', { ...RUN, conclusion: 'failure' }],
    ['a run that is not over', { ...RUN, conclusion: null }],
    ['a run without a commit', { ...RUN, head_sha: undefined }],
  ])('does not trust %s', (_, run) => {
    expect(find(ARTIFACT, run)).toBeNull();
  });

  it.each([
    ['expired', { ...ARTIFACT, expired: true }],
    ['of other files', { ...ARTIFACT, name: artifactName('b'.repeat(40)) }],
    ['without a run', { ...ARTIFACT, workflow_run: null }],
  ])('ignores an artifact %s', (_, artifact) => {
    expect(find(artifact, RUN)).toBeNull();
  });

  it('runs every test when someone re-runs CI, or the tree is unknown', () => {
    expect(find(ARTIFACT, RUN, 2)).toBeNull();
    expect(find(ARTIFACT, RUN, 1, '')).toBeNull();
  });

  it.each([
    ['ci.yml', { ...CI, [YML]: 'yml2' }],
    ['scripts/ci', { ...CI, [SCRIPTS]: 'dir2' }],
    ['no ci.yml', { [SCRIPTS]: 'dir1' }],
  ])('does not trust a run whose commit had another %s', (_, theirs) => {
    expect(find(ARTIFACT, RUN, 1, TREE, theirs as typeof CI)).toBeNull();
  });

  it('tries the next artifact when one is not trusted', () => {
    const api = (url: string) => {
      if (url.includes('/contents/')) return listing(url, CI);
      if (url.includes('/artifacts?'))
        return { artifacts: [ARTIFACT, { ...ARTIFACT, workflow_run: { id: 8 } }] };
      return url.endsWith('/7') ? { ...RUN, conclusion: 'cancelled' } : RUN;
    };
    expect(findVerifiedRun({ tree: TREE, ciFiles: CI, repo: REPO, attempt: 1, api })).toBe(8);
  });
});

describe('verdict', () => {
  const jobs = (gate: object, ...results: string[]) =>
    ({
      gate,
      ...Object.fromEntries(results.map((result, i) => [`job${i}`, { result }])),
    }) as Parameters<typeof verdict>[0];
  const run = { result: 'success', outputs: { skip: 'false' } };
  const skip = { result: 'success', outputs: { skip: 'true' } };

  it('passes when every job passed, or all were skipped on purpose', () => {
    expect(verdict(jobs(run, 'success', 'success'))).toEqual({ passed: true, skipped: false });
    expect(verdict(jobs(skip, 'skipped', 'skipped'))).toEqual({ passed: true, skipped: true });
  });

  it.each(['failure', 'cancelled', 'skipped'])('fails when one job is %s', (result) => {
    expect(verdict(jobs(run, 'success', result)).passed).toBe(false);
  });

  it('fails when the gate failed, said nothing, or there is no job', () => {
    expect(verdict(jobs({ result: 'failure' }, 'skipped')).passed).toBe(false);
    expect(verdict(jobs({ result: 'success', outputs: {} }, 'skipped')).passed).toBe(false);
    expect(verdict(jobs(run)).passed).toBe(false);
    expect(verdict({}).passed).toBe(false);
  });
});

describe('ci.yml', () => {
  const yml = readFileSync('.github/workflows/ci.yml', 'utf8');
  const jobs = [...yml.slice(yml.indexOf('\njobs:')).matchAll(/^ {2}([\w-]+):$/gm)].map(
    ([, name]) => name,
  );

  it('has every other job in the needs of `verify`, so none can fail unseen', () => {
    const needs = /\n {2}verify:[\s\S]*?needs: \[([^\]]+)\]/.exec(yml)?.[1].split(', ');
    expect(jobs).toContain('verify');
    expect(needs?.toSorted()).toEqual(jobs.filter((job) => job !== 'verify').toSorted());
  });
});

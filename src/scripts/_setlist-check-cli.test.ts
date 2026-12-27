// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';

import type { Live } from '@/domain/live/live';

import { draftIssue } from './_setlist-check';
import { runCli } from './_setlist-check-cli';

// It has no official page, so nothing is read from the site.
const one: Live = {
  slug: 'one',
  title: 'Live `$(touch x)`',
  kind: 'solo',
  startDate: '2027-01-01',
  endDate: '2027-01-01',
  venue: null,
  performers: ['watame'],
  guests: [],
  siteUrl: null,
  sources: [],
  reviewedOn: '2026-12-27',
};
const ACTIONS = { GITHUB_ACTIONS: 'true' };

/** A `gh` that answers with these Issues, and only remembers what it was asked to open. */
function setUp(existing: object[] = []) {
  const lines: string[] = [];
  const gh = vi.fn((args: string[], _input?: string) =>
    args.includes('POST') ? 'https://github.com/o/r/issues/1\n' : JSON.stringify([existing]),
  );
  const run = (args: string[], env: Record<string, string> = {}) =>
    runCli(args, {
      lives: [one],
      records: {},
      today: '2027-01-08',
      read: async (url) => Promise.reject(new Error(`read ${url}`)),
      gh,
      env,
      print: (line) => lines.push(line),
    });
  const posts = () =>
    gh.mock.calls.filter(([args]) => args.some((arg) => /POST|--input/.test(arg)));
  return { gh, lines, posts, run };
}

describe('runCli', () => {
  it.each([
    [[], {}],
    [[], ACTIONS],
    [['--since', '2026-01-01'], ACTIONS],
  ])('only lists the Issues without --create: %j %j', async (args, env) => {
    const { gh, lines, posts, run } = setUp();
    await run(args, env);
    expect(posts()).toEqual([]);
    expect(gh).toHaveBeenCalledTimes(1);
    expect(lines.at(-1)).toContain('would open');
  });

  it('asks for every Issue, closed ones and later pages too', async () => {
    // Missing one would open a second Issue for the same live.
    const { gh, run } = setUp();
    await run([]);
    const [args] = gh.mock.calls[0];
    expect(args).toContain('--paginate');
    expect(args.join(' ')).toMatch(/\/issues\?(\S+&)?state=all\b/);
  });

  it('opens the Issue with --create in GitHub Actions, with its text only in the input', async () => {
    const { lines, posts, run } = setUp();
    await run(['--create'], ACTIONS);
    expect(posts()).toHaveLength(1);
    const [args, input] = posts()[0];
    expect(args.join(' ')).not.toContain('touch');
    const { title, body } = draftIssue(one, { kind: 'no-page' });
    expect(JSON.parse(input ?? '')).toEqual({ title, body });
    expect(lines.at(-1)).toBe('- one (no-page): opened https://github.com/o/r/issues/1');
  });

  it('refuses --create anywhere else, and with --since, before asking GitHub', async () => {
    const { gh, run } = setUp();
    await expect(run(['--create'])).rejects.toThrow('only works in GitHub Actions');
    await expect(run(['--create', '--since', '2026-01-01'], ACTIONS)).rejects.toThrow('dry run');
    await expect(run(['--since', 'soon'])).rejects.toThrow('YYYY-MM-DD');
    await expect(run(['--crate'], ACTIONS)).rejects.toThrow();
    expect(gh).not.toHaveBeenCalled();
  });

  it('warns on GitHub about an Issue closed without a record, and opens no other', async () => {
    const closed = {
      ...draftIssue(one, { kind: 'no-page' }),
      state: 'closed',
      user: { login: 'github-actions[bot]', type: 'Bot' },
    };
    const { lines, posts, run } = setUp([closed]);
    await run(['--create'], ACTIONS);
    expect(posts()).toEqual([]);
    expect(lines).toContain('::warning::one: its Issue was closed without a record');
  });
});

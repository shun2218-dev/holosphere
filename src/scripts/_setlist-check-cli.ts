/** The command line of the setlist check, with the network and `gh` passed in (#533). */
import { appendFileSync } from 'node:fs';
import { parseArgs } from 'node:util';

import {
  type CheckDeps,
  checkIssuesIn,
  FIRST_LAST_DAY,
  type IssueDraft,
  type RunOptions,
  runCheck,
} from './_setlist-check';

export interface CliDeps extends CheckDeps, Pick<RunOptions, 'lives' | 'records' | 'today'> {
  /** Runs `gh` with these arguments and this input, and returns what it prints. */
  gh: (args: string[], input?: string) => string;
  env: Readonly<Record<string, string | undefined>>;
  print: (line: string) => void;
}

/** Throws when the run must fail. */
export async function runCli(
  args: string[],
  { lives, records, today, read, gh, env, print }: CliDeps,
): Promise<void> {
  const { values } = parseArgs({
    args,
    options: { create: { type: 'boolean', default: false }, since: { type: 'string' } },
  });
  // Elsewhere it could run beside the job, or as someone whose Issues don't count.
  if (values.create && env.GITHUB_ACTIONS !== 'true') {
    throw new Error('--create only works in GitHub Actions (setlist-check.yml)');
  }
  if (values.since && values.create) throw new Error('--since is only for a dry run');
  const since = values.since ?? FIRST_LAST_DAY;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(since)) throw new Error('--since must be YYYY-MM-DD');

  // Listed, not searched: a new Issue takes a while to show up in a search.
  const issues = () =>
    checkIssuesIn(
      JSON.parse(
        gh(['api', '--paginate', '--slurp', 'repos/{owner}/{repo}/issues?state=all&per_page=100']),
      ),
    );
  // Not retried: a lost answer could mean a second Issue. The next run sees which exist.
  const create = ({ title, body }: IssueDraft) =>
    gh(
      [
        'api',
        '--method',
        'POST',
        'repos/{owner}/{repo}/issues',
        '--input',
        '-',
        '--jq',
        '.html_url',
      ],
      JSON.stringify({ title, body }),
    ).trim();

  const summary: string[] = [];
  try {
    await runCheck({
      lives,
      records,
      today,
      since,
      read,
      issues,
      create: values.create ? create : null,
      log: (line) => {
        print(line);
        summary.push(line);
      },
      warn: (line) => {
        // GitHub shows this form at the top of the run.
        print(`::warning::${line}`);
        summary.push(`- WARNING ${line}`);
      },
    });
  } finally {
    // Also after a failure, so the summary shows what was opened before it.
    if (env.GITHUB_STEP_SUMMARY) {
      appendFileSync(env.GITHUB_STEP_SUMMARY, `${summary.join('\n')}\n`);
    }
  }
}

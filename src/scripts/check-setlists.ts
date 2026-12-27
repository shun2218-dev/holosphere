/**
 * Weekly setlist check (#533): opens one Issue per past live that a person should look at.
 *
 *   npx tsx src/scripts/check-setlists.ts                      # dry run: only prints
 *   npx tsx src/scripts/check-setlists.ts --since 2026-10-01   # dry run with older lives
 *   npx tsx src/scripts/check-setlists.ts --create             # opens the Issues
 *
 * Reads one sitemap and the pages of the lives in question from the official site. Needs an
 * authenticated `gh`. It uses no database, no YouTube API and no secrets of ours, and never
 * changes the site's data: `src/scripts/_setlist-check.ts` has the rules.
 */
import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { parseArgs } from 'node:util';

import { LIVE_SETLISTS } from '@/data/live-setlists';
import { LIVES } from '@/data/lives';
import { japanToday } from '@/domain/talent/next-celebration';
import { HttpError, withRetry } from '@/ingestion/retry';

import { type CheckIssue, FIRST_LAST_DAY, type IssueDraft, runCheck } from './_setlist-check';

const USER_AGENT = 'Mozilla/5.0 (compatible; setlist-check/1.0)';
const TRY_TIMEOUT_MS = 20_000;
const PAUSE_MS = 2_000;

/** One request at a time, with a pause before each. */
async function read(url: string): Promise<string> {
  return withRetry(
    async () => {
      await sleep(PAUSE_MS);
      const res = await fetch(url, {
        headers: { 'User-Agent': USER_AGENT },
        // A page that moved is an answer to look at, not one to follow.
        redirect: 'manual',
        signal: AbortSignal.timeout(TRY_TIMEOUT_MS),
      });
      if (!res.ok) throw new HttpError(res.status, `HTTP ${res.status} for ${url}`);
      return res.text();
    },
    { retries: 2, baseMs: 5_000, label: url },
  );
}

/** `gh` without a shell, so nothing in the input can be read as a command. */
function gh(args: string[], input?: string): string {
  return execFileSync('gh', args, {
    encoding: 'utf8',
    input,
    maxBuffer: 64 * 1024 * 1024,
    timeout: 120_000,
    stdio: ['pipe', 'pipe', 'inherit'],
  });
}

/**
 * Every Issue the job has opened, closed ones too. It lists them instead of searching,
 * because a new Issue takes a while to show up in a search. The marker counts only from
 * the job or the owner, or anyone could stop a live's Issue by writing one.
 */
function checkIssues(): CheckIssue[] {
  const lines = gh([
    'api',
    '--paginate',
    'repos/{owner}/{repo}/issues?state=all&per_page=100',
    '--jq',
    `.[] | select(.pull_request == null)
      | select(.user.login == "github-actions[bot]" or .author_association == "OWNER")
      | select((.body // "") | contains("<!-- setlist-check: "))
      | {state, body} | tojson`,
  ]);
  return lines
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line));
}

/** Not retried: a lost answer could mean a second Issue. The next run sees which exist. */
function createIssue({ title, body }: IssueDraft): string {
  return gh(
    ['api', '--method', 'POST', 'repos/{owner}/{repo}/issues', '--input', '-', '--jq', '.html_url'],
    JSON.stringify({ title, body }),
  ).trim();
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: { create: { type: 'boolean', default: false }, since: { type: 'string' } },
  });
  if (values.since && values.create) throw new Error('--since is only for a dry run');
  const since = values.since ?? FIRST_LAST_DAY;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(since)) throw new Error('--since must be YYYY-MM-DD');

  const lines: string[] = [];
  try {
    await runCheck({
      lives: LIVES,
      records: LIVE_SETLISTS,
      today: japanToday(new Date()),
      since,
      read,
      issues: checkIssues,
      create: values.create ? createIssue : null,
      log: (line) => {
        console.log(line);
        lines.push(line);
      },
    });
  } finally {
    // Also after a failure, so the summary shows what was opened before it.
    if (process.env.GITHUB_STEP_SUMMARY) {
      appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${lines.join('\n')}\n`);
    }
  }
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error('Setlist check failed:', error instanceof Error ? error.message : String(error));
    process.exit(1);
  });

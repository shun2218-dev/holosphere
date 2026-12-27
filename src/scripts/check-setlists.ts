/**
 * Weekly setlist check (#533): opens one Issue per past live that a person should look at.
 *
 *   npx tsx src/scripts/check-setlists.ts                      # dry run: only prints
 *   npx tsx src/scripts/check-setlists.ts --since 2026-10-01   # dry run with older lives
 *   npx tsx src/scripts/check-setlists.ts --create             # only in the workflow
 *
 * `--create` opens the Issues. It is refused outside GitHub Actions: the workflow never runs
 * twice at once, and the job recognises the Issues of its own account.
 *
 * Reads one sitemap and the pages of the lives in question from the official site. Needs an
 * authenticated `gh`. It uses no database, no YouTube API and no secrets of ours, and never
 * changes the site's data: `src/scripts/_setlist-check.ts` has the rules.
 */
import { execFileSync } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';

import { LIVE_SETLISTS } from '@/data/live-setlists';
import { LIVES } from '@/data/lives';
import { japanToday } from '@/domain/talent/next-celebration';
import { HttpError, withRetry } from '@/ingestion/retry';

import { runCli } from './_setlist-check-cli';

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

runCli(process.argv.slice(2), {
  lives: LIVES,
  records: LIVE_SETLISTS,
  today: japanToday(new Date()),
  read,
  gh,
  env: process.env,
  print: (line) => console.log(line),
})
  .then(() => process.exit(0))
  .catch((error) => {
    console.error('Setlist check failed:', error instanceof Error ? error.message : String(error));
    process.exit(1);
  });

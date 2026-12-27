/**
 * Find saved videos whose host isn't the talent of the channel that uploaded them (#583).
 * Before that fix, the poll credited a collab to the channel whose feed it was found in.
 *
 *   1. Without `--check`: only counts the videos and shows the quota a check would cost.
 *   2. `--check`: asks YouTube who uploaded each one, and lists the wrong ones.
 *
 * It NEVER writes to the database: it has no code for it, and its transaction is READ
 * ONLY. The result goes to the screen and to a JSON file, for the owner to look at. How
 * to repair what it finds is decided then.
 *
 * Quota: `videos.list` costs 1 unit per 50 ids, so 10,000 videos cost 200 of the daily
 * 10,000 units. It exits with 1 when it couldn't check every video.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { parse } from 'dotenv';
import { Pool } from 'pg';

import { fetchVideoUploaders } from '@/ingestion/youtube';

import { describe, urlFromEnvFile } from './_db-env';
import { checkHosts, quotaUnits, readSaved, reportLines } from './_wrong-hosts';

const HELP = `Find saved videos whose host didn't upload them. Never writes to the database.

  npx tsx src/scripts/find-wrong-hosts.ts [--env <file>] [--check]

  --env <file>  Env file with POSTGRES_URL, and YOUTUBE_API_KEY for --check
                (default .env.local; POSTGRES_URL_NON_POOLING is preferred).
  --check       Ask YouTube. Without it, only shows how much quota that would use.
  --help        Show this help.
`;

function parseArgs(argv: string[]): { env: string; check: boolean } {
  const options = { env: '.env.local', check: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      console.log(HELP);
      process.exit(0);
    } else if (arg === '--env') {
      i += 1;
      if (!argv[i] || argv[i].startsWith('--')) throw new Error('Missing file for --env');
      options.env = argv[i];
    } else if (arg === '--check') {
      options.check = true;
    } else {
      throw new Error(`Unknown option: ${arg}`);
    }
  }
  return options;
}

async function main(): Promise<number> {
  const { env, check } = parseArgs(process.argv.slice(2));
  const url = urlFromEnvFile(env, true);
  const target = describe(url);
  console.log(`Target: ${target}  (${env})  [read-only]`);

  const pool = new Pool({ connectionString: url, max: 1 });
  let saved: Awaited<ReturnType<typeof readSaved>>;
  try {
    const client = await pool.connect();
    try {
      saved = await readSaved(client);
    } finally {
      client.release();
    }
  } finally {
    await pool.end();
  }
  const { videos, hosts } = saved;
  console.log(
    `${videos.length} saved video(s), ${hosts.size} channel(s) in the roster. ` +
      `A check costs about ${quotaUnits(videos.length)} YouTube quota unit(s).`,
  );
  if (!check) {
    console.log('YouTube was not asked. Add --check to do it.');
    return 0;
  }

  const apiKey = parse(readFileSync(env, 'utf8')).YOUTUBE_API_KEY;
  if (!apiKey) throw new Error(`No YOUTUBE_API_KEY found in "${env}"`);
  const result = await checkHosts(videos, hosts, (ids) => fetchVideoUploaders(ids, apiKey));
  for (const line of reportLines(result)) console.log(line);

  const createdAt = new Date().toISOString();
  const path = `wrong-hosts.${createdAt.replace(/[:.]/g, '-')}.${process.pid}.json`;
  // 'wx' never writes over the file of another run.
  writeFileSync(path, JSON.stringify({ target, createdAt, ...result }, null, 2), { flag: 'wx' });
  console.log(`\nThis run's file: ${path}`);
  return result.error === null ? 0 : 1;
}

main()
  .then((code) => process.exit(code))
  .catch((error) => {
    console.error('Check failed:', error instanceof Error ? error.message : String(error));
    process.exit(1);
  });

/**
 * Give the saved videos of the shared YouTube channel (Fuwawa and Mococo, #532) the
 * host, participants and kind that ingestion now gives new ones. The rule and the
 * hand-kept list are in `@/data/shared-channel`.
 *
 * SAFETY:
 *   - DRY-RUN BY DEFAULT: the session is read-only unless `--apply` is passed.
 *   - Every change is listed on screen and in a JSON file with the values before and
 *     after, which is the record needed to undo it. The file is written before the
 *     database is.
 *   - `--apply` reads, plans and writes in ONE transaction with the rows locked, so a
 *     video saved meanwhile can't be half changed.
 *   - Running it again changes nothing.
 *
 * It uses no YouTube or Gemini API. The pages' nightly numbers follow with the next
 * `refresh-analytics.ts` run.
 */
import { writeFileSync } from 'node:fs';
import { Pool } from 'pg';

import { SHARED_CHANNEL } from '@/data/shared-channel';

import { describe, urlFromEnvFile } from './_db-env';
import {
  planSharedChannelRepairs,
  type SharedChannelRow,
  summarizeRepairs,
} from './_repair-shared-channel';

const HELP = `Repair the videos of the shared channel (DRY-RUN by default; --apply to write).

  npx tsx src/scripts/repair-shared-channel.ts [--env <file>] [--apply]

  --env <file>   Env file with the target POSTGRES_URL (default .env.local;
                 POSTGRES_URL_NON_POOLING is preferred).
  --apply        Actually write. Omit for a dry run (the default).
  --help         Show this help.
`;

function parseArgs(argv: string[]): { env: string; apply: boolean } {
  let env = '.env.local';
  let apply = false;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      console.log(HELP);
      process.exit(0);
    } else if (arg === '--apply') {
      apply = true;
    } else if (arg === '--env') {
      const value = argv[i + 1];
      if (value === undefined || value.startsWith('--')) throw new Error('Missing value for --env');
      env = value;
      i += 1;
    } else {
      throw new Error(`Unknown option: ${arg}`);
    }
  }
  return { env, apply };
}

async function main(): Promise<void> {
  const { env, apply } = parseArgs(process.argv.slice(2));
  const url = urlFromEnvFile(env, true);
  console.log(`Target: ${describe(url)}  (${env})${apply ? '  [APPLY]' : '  [dry run]'}`);

  const pool = new Pool({ connectionString: url, max: 1 });
  const client = await pool.connect();
  try {
    // Postgres itself refuses any write in a dry run.
    await client.query(apply ? 'BEGIN' : 'BEGIN READ ONLY');

    const owners = [...SHARED_CHANNEL.owners];
    const { rows: known } = await client.query<{ id: string }>(
      'SELECT id FROM talents WHERE id = ANY($1::text[])',
      [owners],
    );
    if (known.length !== owners.length) {
      throw new Error(`The talents table must have both ${owners.join(' and ')}.`);
    }

    const { rows } = await client.query<SharedChannelRow>(
      `SELECT s.id, s.title, s.host_id AS "hostId", s.kind,
              ARRAY(SELECT sp.talent_id FROM stream_participants sp
                     WHERE sp.stream_id = s.id ORDER BY sp.talent_id) AS "participantIds"
         FROM streams s
        WHERE s.host_id = ANY($1::text[])
        ORDER BY s.started_at DESC, s.id
        ${apply ? 'FOR UPDATE OF s' : ''}`,
      [owners],
    );

    const repairs = planSharedChannelRepairs(rows);
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const planPath = `shared-channel-repair-plan.${stamp}.json`;
    writeFileSync(planPath, JSON.stringify(repairs, null, 2));

    console.log(
      `Checked ${rows.length} video(s) of the shared channel; ${repairs.length} to change.`,
    );
    for (const [change, count] of summarizeRepairs(repairs)) console.log(`  ${count} × ${change}`);
    // Solo videos are the ones that leave a page, so all of them are listed here.
    const solo = repairs.filter(({ removed }) => removed.length > 0);
    console.log(`Leaving one talent's page (${solo.length}):`);
    for (const { streamId, title, after } of solo) {
      console.log(`  ${streamId} → ${after.hostId}  "${title}"`);
    }
    console.log(`Full list: ${planPath}`);

    if (!apply) {
      await client.query('ROLLBACK');
      console.log('[dry run] nothing written. Re-run with --apply to write.');
      return;
    }

    for (const { streamId, after, added, removed } of repairs) {
      await client.query('UPDATE streams SET host_id = $2, kind = $3 WHERE id = $1', [
        streamId,
        after.hostId,
        after.kind,
      ]);
      await client.query(
        'DELETE FROM stream_participants WHERE stream_id = $1 AND talent_id = ANY($2::text[])',
        [streamId, removed],
      );
      await client.query(
        `INSERT INTO stream_participants (stream_id, talent_id)
         SELECT $1, unnest($2::text[]) ON CONFLICT DO NOTHING`,
        [streamId, added],
      );
    }
    await client.query('COMMIT');
    console.log(`Applied ${repairs.length} change(s).`);
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error('Repair failed:', error instanceof Error ? error.message : String(error));
    process.exit(1);
  });

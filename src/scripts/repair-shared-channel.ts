/**
 * Give the saved videos of the shared YouTube channel (Fuwawa and Mococo, #532) the
 * host, participants and kind that ingestion now gives new ones. The rule and the
 * hand-kept list are in `@/data/shared-channel`.
 *
 *   1. Dry run: lists every change, and writes it to a plan file.
 *   2. The owner reviews that file.
 *   3. `--apply <plan file>` makes exactly those changes.
 *   4. `--revert <apply file>` undoes them, if ever needed.
 *
 * SAFETY:
 *   - DRY-RUN BY DEFAULT: the session is read-only unless `--apply` or `--write` is given.
 *   - `--apply` plans again and writes nothing if that differs from the reviewed plan.
 *   - It locks the videos first, then reads them, plans and writes, in ONE transaction. A
 *     video saved meanwhile is read as saved, and can't be half changed. The lock doesn't
 *     hold up the metrics sweep, which only adds rows that point at these videos.
 *   - Every run leaves its own JSON file, written before the database is, with the values
 *     before and after.
 *   - `--revert` changes a video only if it is still as the repair left it.
 *   - Running `--apply` again changes nothing.
 *
 * It uses no YouTube or Gemini API. The pages' nightly numbers follow with the next
 * `refresh-analytics.ts` run.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { Pool, type PoolClient } from 'pg';

import { SHARED_CHANNEL } from '@/data/shared-channel';

import { describe, urlFromEnvFile } from './_db-env';
import {
  findNearMisses,
  parseRecord,
  planDifferences,
  planRevert,
  planSharedChannelRepairs,
  type RepairRecord,
  type RunMode,
  type SharedChannelRepair,
  type SharedChannelRow,
  summarizeRepairs,
} from './_repair-shared-channel';

const HELP = `Repair the videos of the shared channel (a dry run unless told to write).

  npx tsx src/scripts/repair-shared-channel.ts [--env <file>]
  npx tsx src/scripts/repair-shared-channel.ts [--env <file>] --apply <plan file>
  npx tsx src/scripts/repair-shared-channel.ts [--env <file>] --revert <apply file> [--write]

  --env <file>      Env file with the target POSTGRES_URL (default .env.local;
                    POSTGRES_URL_NON_POOLING is preferred).
  --apply <file>    Write the changes in this file, from a dry run the owner approved.
                    Stops if the changes needed now aren't the same.
  --revert <file>   Undo the run that left this file. Only shows what it would do.
  --write           With --revert: actually write.
  --help            Show this help.
`;

interface Options {
  env: string;
  mode: RunMode;
  /** The approved plan to apply, or the applied record to revert. */
  file: string | null;
  write: boolean;
}

function parseArgs(argv: string[]): Options {
  const options: Options = { env: '.env.local', mode: 'dry-run', file: null, write: false };
  let write = false;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const value = (): string => {
      i += 1;
      const next = argv[i];
      if (next === undefined || next.startsWith('--')) throw new Error(`Missing file for ${arg}`);
      return next;
    };
    if (arg === '--help' || arg === '-h') {
      console.log(HELP);
      process.exit(0);
    } else if (arg === '--env') {
      options.env = value();
    } else if (arg === '--apply' || arg === '--revert') {
      if (options.file) throw new Error('Use only one of --apply and --revert.');
      options.mode = arg === '--apply' ? 'apply' : 'revert';
      options.file = value();
    } else if (arg === '--write') {
      write = true;
    } else {
      throw new Error(`Unknown option: ${arg}`);
    }
  }
  if (write && options.mode !== 'revert') throw new Error('--write only goes with --revert.');
  options.write = options.mode === 'apply' || write;
  return options;
}

/**
 * Lock videos against other writers and wait for any that are being saved. This must be
 * its own statement: one that also read the participants would see them as they were
 * before the wait. NO KEY UPDATE still lets other tables add rows that point here.
 */
async function lockStreams(client: PoolClient, where: string, param: string[]): Promise<string[]> {
  const { rows } = await client.query<{ id: string }>(
    `SELECT id FROM streams WHERE ${where} ORDER BY id FOR NO KEY UPDATE`,
    [param],
  );
  return rows.map(({ id }) => id);
}

async function readStreams(
  client: PoolClient,
  where: string,
  param: string[],
): Promise<SharedChannelRow[]> {
  const { rows } = await client.query<SharedChannelRow>(
    `SELECT s.id, s.title, s.host_id AS "hostId", s.kind,
            ARRAY(SELECT sp.talent_id FROM stream_participants sp
                   WHERE sp.stream_id = s.id ORDER BY sp.talent_id) AS "participantIds"
       FROM streams s
      WHERE ${where}
      ORDER BY s.started_at DESC, s.id`,
    [param],
  );
  return rows;
}

async function write(client: PoolClient, repairs: readonly SharedChannelRepair[]): Promise<void> {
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
}

/** Every changed title, by what happens to it, then the ones to check by hand. */
function printChanges(
  repairs: readonly SharedChannelRepair[],
  nearMisses: RepairRecord['nearMisses'],
) {
  for (const [change, count] of summarizeRepairs(repairs)) console.log(`  ${count} × ${change}`);
  const list = (heading: string, lines: string[]) => {
    console.log(`\n${heading} (${lines.length}):`);
    for (const line of lines) console.log(`  ${line}`);
  };
  const gaining = repairs.filter(({ added }) => added.length > 0);
  const leaving = repairs.filter(({ removed }) => removed.length > 0);
  const other = repairs.filter(({ added, removed }) => added.length + removed.length === 0);
  list(
    'Added to a talent',
    gaining.map((r) => `${r.streamId} +${r.added.join(' +')}  "${r.title}"`),
  );
  list(
    'Taken from a talent',
    leaving.map((r) => `${r.streamId} -${r.removed.join(' -')}  "${r.title}"`),
  );
  list(
    'Only the host or the kind changes',
    other.map((r) => `${r.streamId} → ${r.after.hostId}, ${r.after.kind}  "${r.title}"`),
  );
  list(
    'Left with both, but the title hints at one. Check these by hand',
    nearMisses.map((r) => `${r.streamId}  "${r.title}"`),
  );
}

async function main(): Promise<void> {
  const { env, mode, file, write: writes } = parseArgs(process.argv.slice(2));
  const url = urlFromEnvFile(env, true);
  const target = describe(url);
  console.log(`Target: ${target}  (${env})  [${mode}${writes ? '' : ', nothing is written'}]`);

  // Checked before connecting, so that a wrong file never gets near the database.
  const source = file
    ? parseRecord(readFileSync(file, 'utf8'), mode === 'apply' ? 'dry-run' : 'apply', target)
    : null;

  const pool = new Pool({ connectionString: url, max: 1 });
  const client = await pool.connect();
  try {
    // Postgres itself refuses any write in a dry run. Each statement of a run that writes
    // must see what was committed before it (READ COMMITTED), for the read after the lock.
    await client.query(
      writes
        ? 'BEGIN ISOLATION LEVEL READ COMMITTED READ WRITE'
        : 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY',
    );
    // Give up instead of waiting forever for another writer.
    await client.query("SET LOCAL lock_timeout = '30s'");

    const owners = [...SHARED_CHANNEL.owners];
    const { rows: known } = await client.query<{ id: string }>(
      'SELECT id FROM talents WHERE id = ANY($1::text[])',
      [owners],
    );
    if (known.length !== owners.length) {
      throw new Error(`The talents table must have both ${owners.join(' and ')}.`);
    }

    let repairs: SharedChannelRepair[];
    let nearMisses: RepairRecord['nearMisses'] = [];
    if (mode === 'revert' && source) {
      const ids = source.repairs.map(({ streamId }) => streamId);
      if (writes) await lockStreams(client, 'id = ANY($1::text[])', ids);
      const plan = planRevert(
        source.repairs,
        await readStreams(client, 's.id = ANY($1::text[])', ids),
      );
      repairs = plan.reverts;
      console.log(
        `${repairs.length} video(s) to put back; ${plan.skipped.length} changed since, left alone.`,
      );
      for (const id of plan.skipped) console.log(`  left alone: ${id}`);
    } else {
      const rows = writes
        ? await readStreams(
            client,
            's.id = ANY($1::text[])',
            await lockStreams(client, 'host_id = ANY($1::text[])', owners),
          )
        : await readStreams(client, 's.host_id = ANY($1::text[])', owners);
      repairs = planSharedChannelRepairs(rows);
      nearMisses = findNearMisses(rows);
      console.log(
        `Checked ${rows.length} video(s) of the shared channel; ${repairs.length} to change.`,
      );
      if (source) {
        if (repairs.length === 0) {
          await client.query('ROLLBACK');
          console.log('Nothing is left to change. Nothing was written.');
          return;
        }
        const different = planDifferences(source.repairs, repairs);
        if (different.length > 0) {
          throw new Error(
            `${different.length} video(s) differ from the reviewed plan, so nothing was written: ` +
              `${different.slice(0, 20).join(', ')}${different.length > 20 ? ', …' : ''}. ` +
              'Do another dry run and have it reviewed.',
          );
        }
      }
    }
    printChanges(repairs, nearMisses);

    const createdAt = new Date().toISOString();
    const stamp = createdAt.replace(/[:.]/g, '-');
    const label = mode === 'revert' && !writes ? 'revert-dry-run' : mode;
    const recordPath = `shared-channel-repair-plan.${label}.${stamp}.${process.pid}.json`;
    const record: RepairRecord = {
      mode,
      target,
      createdAt,
      committed: false,
      source: file,
      repairs,
      nearMisses,
    };
    // 'wx' never writes over the file of another run.
    writeFileSync(recordPath, JSON.stringify(record, null, 2), { flag: 'wx' });
    console.log(`\nThis run's file: ${recordPath}`);

    if (!writes) {
      await client.query('ROLLBACK');
      console.log(
        mode === 'dry-run'
          ? `Nothing was written. Once the owner approves that file: --apply ${recordPath}`
          : 'Nothing was written. Add --write to put them back.',
      );
      return;
    }

    await write(client, repairs);
    await client.query('COMMIT');
    writeFileSync(recordPath, JSON.stringify({ ...record, committed: true }, null, 2));
    console.log(`Changed ${repairs.length} video(s).`);
    if (mode === 'apply') console.log(`To undo it: --revert ${recordPath}`);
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

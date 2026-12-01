/**
 * The parts of `sync-roster.ts` that choose the database and run the SQL (#365).
 * They are here so that tests can import them without running the script.
 */
import { Client } from 'pg';

import { isLocalHost } from './_db-env';
import {
  choosePlan,
  diffRoster,
  isEmpty,
  type Options,
  type Plan,
  planId,
  type Row,
  SELECT_TALENTS,
  undoSql,
  writePlan,
} from './_roster-sync';

/**
 * The database named in the URL itself, or an empty string if it isn't safe to use.
 *
 * With an unescaped "/", "?" or "#" in the password, pg can read the user as the
 * host, and parts of the password as the port and database. The real "@" is then
 * after the host, where a valid URL has none. Without a database in the URL, pg
 * would use PGDATABASE or a user name instead.
 */
function databaseInUrl(url: string): string {
  try {
    // Like pg, allow an empty host after the "@".
    const { protocol, pathname, search, hash } = new URL(
      URL.canParse(url) ? url : url.replace('@/', '@localhost/'),
    );
    const misread = hash !== '' || `${pathname}${search}`.includes('@');
    return /^postgres(ql)?:$/.test(protocol) && !misread ? pathname.slice(1) : '';
  } catch {
    return '';
  }
}

/**
 * Makes a client, without connecting, and the target to show. Throws if the URL
 * could be misread, or if its database isn't local and `remote` is false.
 */
export function openTarget(url: string, remote: boolean): { client: Client; target: string } {
  // Never put any part of the URL in this error: it could be part of the password.
  const invalid = new Error(
    "The database URL isn't valid. It must be like postgres://user:password@host/database, " +
      'with the user name and password URL-encoded. Sockets and "#" aren\'t supported.',
  );
  const named = databaseInUrl(url);
  if (!/^[\w-]+$/.test(named)) throw invalid;

  const client = new Client({ connectionString: url, connectionTimeoutMillis: 10_000 });
  // Where pg will really connect: "?host=" and PGHOST can change the host.
  const { host, port, database } = client;
  if (database !== named || !/^[\w.:[\]-]+$/.test(host)) throw invalid;

  const bracketed = host.includes(':') && !host.startsWith('[') ? `[${host}]` : host;
  if (!remote && !isLocalHost(`postgres://${bracketed}/`)) {
    throw new Error(`"${host}" isn't on this computer. Use --remote if you meant that database.`);
  }
  return { client, target: `${bracketed}:${port}/${database}` };
}

/** Quoted, so that spaces, NULL and control characters can be seen. */
const show = (value: string | null) => (value === null ? 'NULL' : JSON.stringify(value));

function printDiff(roster: Row[], database: Row[], options: Options): Plan {
  const diff = diffRoster(roster, database);
  const plan = choosePlan(diff, options);
  const chosen = new Set([
    ...plan.updates.flatMap(({ id, changes }) => changes.map(({ column }) => `${id}.${column}`)),
    ...plan.inserts.map(({ id }) => id),
  ]);
  const mark = (key: string) => (chosen.has(key) ? 'WRITE' : 'show ');

  console.log(`Roster: ${roster.length} talents. Database: ${database.length} talents.`);
  console.log(`\nDifferent: ${diff.updates.length} talents (current -> roster)`);
  for (const { id, changes } of diff.updates) {
    for (const { column, current, next } of changes) {
      console.log(
        `  ${mark(`${id}.${column}`)} ${id}.${column}: ${show(current)} -> ${show(next)}`,
      );
    }
  }
  console.log(`\nNot in the database: ${diff.missing.length}`);
  for (const row of diff.missing) console.log(`  ${mark(row.id)} ${JSON.stringify(row)}`);
  console.log(`\nNot in the roster (never changed): ${diff.extra.length}`);
  for (const id of diff.extra) console.log(`  ${show(id)}`);

  const missing = new Set(diff.missing.map(({ id }) => id));
  const existing = options.insert.filter((id) => !missing.has(id));
  if (existing.length > 0) console.log(`\nAlready in the database: ${existing.join(', ')}`);
  return plan;
}

/**
 * Reads, makes the plan and prints it. It only writes with `--apply` and the ID of
 * that same plan. `client` must already be connected.
 */
export async function run(
  client: Pick<Client, 'query'>,
  options: Options,
  target: string,
  roster: Row[],
): Promise<void> {
  await client.query(
    options.apply
      ? 'BEGIN ISOLATION LEVEL READ COMMITTED READ WRITE'
      : 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY',
  );
  try {
    await client.query("SET LOCAL lock_timeout = '10s'");
    const { rows } = await client.query<Row>(SELECT_TALENTS);
    const plan = printDiff(roster, rows, options);

    if (isEmpty(plan)) {
      await client.query('ROLLBACK');
      const chose = options.columns.length + options.insert.length > 0;
      console.log(chose ? '\nThere is nothing to write.' : '\nNothing chosen, nothing written.');
      return;
    }

    const id = planId(target, plan);
    const summary = `${plan.updates.length} talents to update, ${plan.inserts.length} to add`;
    console.log(`\nPlan ${id} for ${target}: ${summary}`);
    if (options.apply && options.plan !== id) {
      throw new Error(
        `This isn't plan ${JSON.stringify(options.plan)}. The target, the choice or the data is ` +
          'different, so nothing was written. Run the dry run and review it again.',
      );
    }
    // Before the write, so it's on screen even if the connection is lost.
    console.log(`\n-- Undo SQL for plan ${id}, only for ${target}. Save it.`);
    console.log(undoSql(plan).join('\n\n'));

    if (!options.apply) {
      await client.query('ROLLBACK');
      console.log(`\nDry run: nothing written. To write it, add: --apply --plan ${id}`);
      return;
    }
    await writePlan((text, values) => client.query(text, values), plan);
  } catch (error) {
    // Losing the connection rolls back too, so only the first error matters.
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  }

  try {
    await client.query('COMMIT');
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(
      `COMMIT failed (${reason}), so the changes may or may not be saved. Run the dry run to check.`,
    );
  }
  console.log('\nWritten.');
}

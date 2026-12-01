/**
 * Compare the roster (`src/data/hololive.ts`) with a database's `talents` table,
 * and write only what the operator chooses (#365). `HELP` below has the steps.
 *
 * - Without `--apply`, it reads in a READ ONLY transaction.
 * - `--apply` needs the ID of the plan from the dry run. It makes the plan again
 *   in the transaction that writes it, and stops if the ID is different.
 * - Each UPDATE also checks the current values, for changes made after that. If
 *   any write doesn't affect exactly one row, everything is rolled back.
 * - It never runs a DELETE. It only prints undo SQL, which the operator can run.
 */
import { Client } from 'pg';

import { TALENTS } from '@/data/hololive';

import { isLocalHost, urlFromEnvFile } from './_db-env';
import {
  choosePlan,
  diffRoster,
  isEmpty,
  type Options,
  type Plan,
  parseOptions,
  planId,
  type Row,
  rosterRow,
  SELECT_TALENTS,
  UPDATABLE_COLUMNS,
  undoSql,
  writePlan,
} from './_roster-sync';

const HELP = `Compare the roster with a database's talents table. Writes nothing by default.

  npx tsx src/scripts/sync-roster.ts --env <file> [options]

  --env <file>      Required. The env file with the database's POSTGRES_URL
                    (POSTGRES_URL_NON_POOLING or DATABASE_URL_UNPOOLED is used first).
  --remote          Required for any database that isn't on this computer, even
                    for a dry run.
  --columns <list>  Update these columns for every talent in both.
                    Allowed: ${UPDATABLE_COLUMNS.join(', ')}. Other differences are only shown.
  --insert <ids>    Add these roster talents, if the database doesn't have them.
  --apply           Write the chosen changes. Needs --plan.
  --plan <id>       The plan ID from the dry run. If anything that would be
                    written is different now, nothing is written.
  --help            Show this help.

Steps (for production: --env .env.production --remote, with the owner's approval
before the first step, and again for step 4):
  1. See every difference:       --env <file>
  2. Choose what to write:       --env <file> --columns color
     (or, for new talents:       --env <file> --insert <id>,<id>)
  3. Check the changes, the target and the undo SQL. Save the whole output.
  4. Write it:                   the options from step 2, then --apply --plan <id>
  5. Run step 2 again. It should say there is nothing to write.

To undo it, run the saved SQL on the same database, for example with psql. Each
block changes everything or nothing, and stops if any of its rows has changed. The
block for new talents also stops if any table has rows that point at them.

The site doesn't show the changes straight away. See "Updating talents in the
database" in README.md, which also explains why your local database must match
before you use copy-local-to-prod.ts.
`;

/** Where pg will really connect: a `?host=` in the URL overrides its main host. */
function checkedTarget(client: Client, remote: boolean): string {
  const { host, port, database } = client;
  // A password with an unescaped "/" or "@" could end up in these, so check first.
  if (!database || !/^[\w-]+$/.test(database) || !/^[\w.:[\]-]+$/.test(host)) {
    throw new Error("The URL's host or database name isn't valid. Is the password URL-encoded?");
  }
  const bracketed = host.includes(':') && !host.startsWith('[') ? `[${host}]` : host;
  if (!remote && !isLocalHost(`postgres://${bracketed}/`)) {
    throw new Error(`"${host}" isn't on this computer. Use --remote if you meant that database.`);
  }
  return `${bracketed}:${port}/${database}`;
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

async function run(client: Client, options: Options, target: string): Promise<void> {
  await client.query(
    options.apply
      ? 'BEGIN ISOLATION LEVEL READ COMMITTED READ WRITE'
      : 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY',
  );
  try {
    await client.query("SET LOCAL lock_timeout = '10s'");
    const { rows } = await client.query<Row>(SELECT_TALENTS);
    const plan = printDiff(TALENTS.map(rosterRow), rows, options);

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

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  if (args.includes('--help') || args.includes('-h')) {
    console.log(HELP);
    return;
  }
  const options = parseOptions(
    args,
    TALENTS.map(({ id }) => id),
  );
  const client = new Client({
    connectionString: urlFromEnvFile(options.env, true),
    connectionTimeoutMillis: 10_000,
  });
  // Without a listener, losing the connection between queries would crash here.
  client.on('error', () => {});
  const target = checkedTarget(client, options.remote);
  console.log(`Target: ${target}  (${options.env})${options.apply ? '' : '  [dry run]'}`);

  await client.connect();
  try {
    await run(client, options, target);
  } finally {
    await client.end();
  }
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error('Roster sync failed:', error instanceof Error ? error.message : String(error));
    process.exit(1);
  });

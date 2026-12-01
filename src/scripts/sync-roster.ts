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
import { TALENTS } from '@/data/hololive';

import { urlFromEnvFile } from './_db-env';
import { parseOptions, rosterRow, UPDATABLE_COLUMNS } from './_roster-sync';
import { openTarget, run } from './_roster-sync-run';

const HELP = `Compare the roster with a database's talents table. Writes nothing by default.

  npx tsx src/scripts/sync-roster.ts --env <file> [options]

  --env <file>      Required. The env file with the database's POSTGRES_URL
                    (POSTGRES_URL_NON_POOLING or DATABASE_URL_UNPOOLED is used first).
                    Put the URL in quotes, and URL-encode its user name and password.
  --remote          Required for any database that isn't on this computer, even
                    for a dry run.
  --columns <list>  Update these columns for every talent in both.
                    Allowed: ${UPDATABLE_COLUMNS.join(', ')}. Other differences are only shown.
  --insert <ids>    Add these roster talents, if the database doesn't have them.
  --apply           Write the chosen changes. Needs --plan.
  --plan <id>       The plan ID from the dry run. If anything that would be
                    written is different now, nothing is written.
  --help            Show this help.

If a new talent's generation is new too, don't add them until the release that knows
it is live and nothing uses the old code: it can't read the roster with them in it. To
roll back that release, undo them first. See the same section of README.md as below.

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
block for new talents also stops if any table has rows that point at them, or if
any foreign key to talents isn't to exactly its id column. It also stops, without
deleting anything, if it waits over 10 seconds for a lock. You can run it again later.

After undoing it in production, don't use copy-local-to-prod.ts until you've also
undone it locally, with the SQL saved from the LOCAL run. Never run production's
undo SQL there. If you don't have the local SQL, or it stops, don't copy.

The site doesn't show changes straight away, and the same is true after an undo.
See "Updating talents in the database" in README.md. It also explains why your
local database must match before you use copy-local-to-prod.ts.
`;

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
  const { client, target } = openTarget(urlFromEnvFile(options.env, true), options.remote);
  // Without a listener, losing the connection between queries would crash here.
  client.on('error', () => {});
  console.log(`Target: ${target}  (${options.env})${options.apply ? '' : '  [dry run]'}`);

  await client.connect();
  try {
    await run(client, options, target, TALENTS.map(rosterRow));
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

/**
 * Backfill `talents.name_jp` in a target database from the canonical roster.
 *
 * SAFETY: this script issues ONLY `UPDATE` (and `SELECT` for the plan/verify). It
 * never DELETEs or INSERTs, so it cannot remove, replace, or duplicate any row — it
 * can only set `name_jp` on talents that already exist. Talents missing from the
 * target are a no-op. It is idempotent: the `name_jp IS DISTINCT FROM $1` predicate
 * means a re-run touches nothing. Every UPDATE runs inside one transaction, so it
 * all lands or none of it does.
 *
 * Used to populate PRODUCTION after the additive `ADD COLUMN name_jp` migration
 * (which leaves every row NULL). Production must be backfilled this way — never with
 * `seed.ts`, which wipes tables.
 *
 * Usage:
 *   npx tsx src/scripts/backfill-name-jp.ts [--env <file>] [--dry-run]
 *
 *   --env <file>   Env file with the target POSTGRES_URL (default .env.production;
 *                  POSTGRES_URL_NON_POOLING preferred for a direct connection).
 *   --dry-run      Report what would change; write nothing.
 *   --help         Show this help.
 */
import { readFileSync } from 'node:fs';
import { parse } from 'dotenv';
import { Pool } from 'pg';

import { TALENTS } from '@/data/hololive';

const HELP = `Backfill talents.name_jp from the canonical roster (UPDATE-only, idempotent).

  npx tsx src/scripts/backfill-name-jp.ts [--env <file>] [--dry-run]

  --env <file>   Env file with the target POSTGRES_URL (default .env.production;
                 POSTGRES_URL_NON_POOLING preferred for a direct connection).
  --dry-run      Report what would change; write nothing.
  --help         Show this help.
`;

interface CliOptions {
  env: string;
  dryRun: boolean;
}

function parseArgs(argv: string[]): CliOptions {
  let env = '.env.production';
  let dryRun = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    switch (arg) {
      case '--help':
      case '-h':
        console.log(HELP);
        process.exit(0);
        break;
      case '--env': {
        const value = argv[i + 1];
        if (value === undefined || value.startsWith('--'))
          throw new Error('Missing value for --env');
        env = value;
        i += 1;
        break;
      }
      case '--dry-run':
        dryRun = true;
        break;
      default:
        throw new Error(`Unknown option: ${arg}`);
    }
  }

  return { env, dryRun };
}

/** Read one env file (without touching process.env) and pick a Postgres URL. */
function urlFromEnvFile(path: string): string {
  let env: Record<string, string>;
  try {
    env = parse(readFileSync(path));
  } catch (error) {
    throw new Error(
      `Could not read env file "${path}": ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  const url = env.POSTGRES_URL_NON_POOLING || env.DATABASE_URL_UNPOOLED || env.POSTGRES_URL;
  if (!url) throw new Error(`No POSTGRES_URL found in "${path}"`);
  return url.trim();
}

/** "host:port/db" for logging — never the credentials. */
function describe(url: string): string {
  try {
    const parsed = new URL(url);
    return `${parsed.hostname}:${parsed.port || '5432'}${parsed.pathname}`;
  } catch {
    return '<unparseable url>';
  }
}

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));
  const url = urlFromEnvFile(options.env);

  // Only the talents that actually carry a Japanese name; the rest (AZKi, IRyS)
  // are intentionally left NULL and resolve to the English fallback.
  const roster = TALENTS.filter((t) => t.nameJp).map((t) => ({
    id: t.id,
    nameJp: t.nameJp as string,
  }));

  console.log(`Target: ${describe(url)}  (${options.env})${options.dryRun ? '  [dry run]' : ''}`);
  console.log(`Roster talents with a Japanese name: ${roster.length}`);

  const pool = new Pool({ connectionString: url, max: 4 });
  try {
    // ---- Plan: read current values (read-only) and diff against the roster.
    const ids = roster.map((r) => r.id);
    const { rows: current } = await pool.query<{ id: string; name_jp: string | null }>(
      'SELECT id, name_jp FROM talents WHERE id = ANY($1::text[])',
      [ids],
    );
    const currentById = new Map(current.map((r) => [r.id, r.name_jp]));

    const toUpdate = roster.filter(
      (r) => currentById.has(r.id) && currentById.get(r.id) !== r.nameJp,
    );
    const alreadyCorrect = roster.filter((r) => currentById.get(r.id) === r.nameJp);
    const missing = roster.filter((r) => !currentById.has(r.id));

    console.log(
      `Plan: ${toUpdate.length} to update, ${alreadyCorrect.length} already correct, ` +
        `${missing.length} not present in target.`,
    );
    if (missing.length > 0) {
      console.warn(`  Not in target (skipped): ${missing.map((r) => r.id).join(', ')}`);
    }

    if (options.dryRun) {
      for (const r of toUpdate.slice(0, 10)) {
        console.log(`  [dry] ${r.id}: ${currentById.get(r.id) ?? 'NULL'} -> ${r.nameJp}`);
      }
      if (toUpdate.length > 10) console.log(`  [dry] …and ${toUpdate.length - 10} more.`);
      console.log('[dry] nothing written.');
      return;
    }

    // ---- Apply: UPDATE-only, in a single transaction. No DELETE, no INSERT.
    const client = await pool.connect();
    let updated = 0;
    try {
      await client.query('BEGIN');
      for (const r of roster) {
        const res = await client.query(
          'UPDATE talents SET name_jp = $1 WHERE id = $2 AND name_jp IS DISTINCT FROM $1',
          [r.nameJp, r.id],
        );
        updated += res.rowCount ?? 0;
      }
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
    console.log(`Updated ${updated} row(s).`);

    // ---- Verify.
    const {
      rows: [verify],
    } = await pool.query<{ total: number; with_jp: number }>(
      'SELECT count(*)::int AS total, count(name_jp)::int AS with_jp FROM talents',
    );
    console.log(`Verify: ${verify.with_jp}/${verify.total} talents now have name_jp.`);
  } finally {
    await pool.end();
  }
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error('Backfill failed:', error instanceof Error ? error.message : String(error));
    process.exit(1);
  });

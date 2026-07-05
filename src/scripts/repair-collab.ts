/**
 * Repair phantom collaboration edges in an existing database.
 *
 * BACKGROUND: `streams.kind`/`stream_participants` were populated from an LLM
 * extraction that sometimes credited the *original artist* of a cover/dance video
 * as a participant even when they never appeared (e.g. "踊ってみた … by Mori
 * Calliope"). Those phantom edges pollute the collaboration graph, the branch
 * matrix, and per-talent collab counts. The deterministic decollab filter
 * (`@/ingestion/_decollab`, now applied at ingestion) decides which edges are
 * phantom; this script applies the same decision to data already persisted.
 *
 * SAFETY:
 *   - DRY-RUN BY DEFAULT. Nothing is written unless `--apply` is passed.
 *   - The full plan is always written to a timestamped JSON file — the audit
 *     trail and the data needed to reverse the change (each removed edge + the
 *     stream's original kind).
 *   - On `--apply`, every change runs in ONE transaction (all-or-nothing): the
 *     phantom `stream_participants` rows are DELETEd and a stream that drops to a
 *     single participant is UPDATEd to `kind='solo'` (honouring the ingest
 *     invariant that a solo stream is exactly `[hostId]`).
 *   - Idempotent: a re-run finds nothing to strip (the filter is deterministic).
 *
 * Usage:
 *   npx tsx src/scripts/repair-collab.ts [--env <file>] [--apply] [--limit N]
 *
 *   --env <file>   Env file with the target POSTGRES_URL (default .env.local;
 *                  POSTGRES_URL_NON_POOLING preferred for a direct connection).
 *   --apply        Actually write. Omit for a dry run (the default).
 *   --limit N      Only consider the first N collab streams (smoke-testing).
 *   --help         Show this help.
 */
import { writeFileSync } from 'node:fs';
import { Pool } from 'pg';
import { describe, urlFromEnvFile } from './_db-env';
import { type CollabRow, planCollabRepairs } from './_repair-collab';

const HELP = `Repair phantom collaboration edges (DRY-RUN by default; --apply to write).

  npx tsx src/scripts/repair-collab.ts [--env <file>] [--apply] [--limit N]

  --env <file>   Env file with the target POSTGRES_URL (default .env.local).
  --apply        Actually write. Omit for a dry run (the default).
  --limit N      Only consider the first N collab streams (smoke-testing).
  --help         Show this help.
`;

interface CliOptions {
  env: string;
  apply: boolean;
  limit?: number;
}

function parseArgs(argv: string[]): CliOptions {
  let env = '.env.local';
  let apply = false;
  let limit: number | undefined;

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
      case '--apply':
        apply = true;
        break;
      case '--limit': {
        const value = argv[i + 1];
        if (value === undefined || value.startsWith('--'))
          throw new Error('Missing value for --limit');
        limit = Number(value);
        if (!Number.isInteger(limit) || limit <= 0)
          throw new Error('--limit must be a positive integer');
        i += 1;
        break;
      }
      default:
        throw new Error(`Unknown option: ${arg}`);
    }
  }

  return { env, apply, limit };
}

interface RawCollabRow {
  id: string;
  title: string;
  host_id: string;
  participant_ids: string[];
}

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));
  const url = urlFromEnvFile(options.env, true);

  console.log(
    `Target: ${describe(url)}  (${options.env})${options.apply ? '  [APPLY]' : '  [dry run]'}`,
  );

  const pool = new Pool({ connectionString: url, max: 4 });
  try {
    // ---- Build the name lookup from the roster (full name + Japanese name).
    const { rows: talents } = await pool.query<{
      id: string;
      name: string;
      name_jp: string | null;
    }>('SELECT id, name, name_jp FROM talents');
    const namesById = new Map(
      talents.map((t) => [t.id, [t.name, t.name_jp].filter((n): n is string => Boolean(n))]),
    );
    const lookup = (id: string): readonly string[] => namesById.get(id) ?? [];
    // Whole-roster name pool for the adjacency check (recognise a performer
    // credited beside a non-participant roster member).
    const rosterNames = [...namesById.values()].flat();

    // ---- Load every collab stream with its full participant set (host included).
    const { rows: raw } = await pool.query<RawCollabRow>(
      `SELECT s.id, s.title, s.host_id,
              array_remove(array_agg(sp.talent_id), NULL) AS participant_ids
         FROM streams s
         LEFT JOIN stream_participants sp ON sp.stream_id = s.id
        WHERE s.kind = 'collab'
        GROUP BY s.id
        ORDER BY s.id
        ${options.limit ? `LIMIT ${options.limit}` : ''}`,
    );

    const rows: CollabRow[] = raw.map((r) => ({
      id: r.id,
      title: r.title,
      hostId: r.host_id,
      participantIds: r.participant_ids,
    }));

    const repairs = planCollabRepairs(rows, lookup, rosterNames);
    const toSolo = repairs.filter((r) => r.afterKind === 'solo');
    const edgesRemoved = repairs.reduce((sum, r) => sum + r.removed.length, 0);

    console.log(
      `Scanned ${rows.length} collab streams. ` +
        `${repairs.length} need repair (${toSolo.length} → solo), ${edgesRemoved} phantom edge(s) to remove.`,
    );

    // ---- Always write the full plan: audit trail + reversal data.
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const planPath = `collab-repair-plan.${stamp}.json`;
    writeFileSync(planPath, JSON.stringify(repairs, null, 2));
    console.log(`Wrote full plan (${repairs.length} repairs) to ${planPath}`);

    for (const r of repairs.slice(0, 25)) {
      console.log(`  [${r.afterKind}] ${r.streamId} "${r.title}"  −${JSON.stringify(r.removed)}`);
    }
    if (repairs.length > 25) console.log(`  …and ${repairs.length - 25} more (see ${planPath}).`);

    if (repairs.length === 0) {
      console.log('Nothing to repair.');
      return;
    }
    if (!options.apply) {
      console.log('[dry run] nothing written. Re-run with --apply to commit.');
      return;
    }

    // ---- Apply: DELETE phantom edges + UPDATE kind, all in one transaction.
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      for (const repair of repairs) {
        await client.query(
          'DELETE FROM stream_participants WHERE stream_id = $1 AND talent_id = ANY($2::text[])',
          [repair.streamId, repair.removed],
        );
        if (repair.afterKind === 'solo') {
          await client.query("UPDATE streams SET kind = 'solo' WHERE id = $1", [repair.streamId]);
        }
      }
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
    console.log(
      `Applied ${repairs.length} repair(s): removed ${edgesRemoved} edge(s), ${toSolo.length} stream(s) → solo.`,
    );

    // ---- Verify.
    const {
      rows: [verify],
    } = await pool.query<{ collab: number; solo: number }>(
      "SELECT count(*) FILTER (WHERE kind = 'collab')::int AS collab, count(*) FILTER (WHERE kind = 'solo')::int AS solo FROM streams",
    );
    console.log(`Verify: ${verify.collab} collab / ${verify.solo} solo streams now.`);
  } finally {
    await pool.end();
  }
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error('Repair failed:', error instanceof Error ? error.message : String(error));
    process.exit(1);
  });

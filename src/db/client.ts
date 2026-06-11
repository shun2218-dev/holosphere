import 'server-only';

import { sql } from '@vercel/postgres';
import { drizzle as drizzleNode, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { drizzle as drizzleVercel } from 'drizzle-orm/vercel-postgres';
import { Pool } from 'pg';

import { schema } from './schema';

/**
 * Drizzle client for HoloSphere.
 *
 * Both code paths talk to the **same Vercel Postgres** database; only the wire
 * driver differs by environment:
 *
 *   - On Vercel (`process.env.VERCEL`), use `@vercel/postgres` — its serverless
 *     HTTP/WebSocket driver pools connections efficiently across function
 *     invocations, which is the recommended driver for Vercel deployments.
 *   - Everywhere else (local dev, CI), use `node-postgres` over plain TCP. The
 *     serverless driver is WebSocket-only and can't reach a standard Postgres
 *     (e.g. a CI service container) without a proxy, so TCP keeps dev/CI simple.
 *
 * `server-only` makes an accidental import from a Client Component a build error,
 * so credentials and query logic never reach the browser bundle. The relational
 * query API (`db.query.*`) is enabled by passing `{ schema }`.
 */
export type Database = NodePgDatabase<typeof schema>;

function createDatabase(): Database {
  if (process.env.VERCEL) {
    // Structurally compatible with NodePgDatabase for our usage (query/insert/
    // delete/transaction); both extend Drizzle's PgDatabase base.
    return drizzleVercel(sql, { schema }) as unknown as Database;
  }

  const connectionString = process.env.POSTGRES_URL;
  if (!connectionString) {
    throw new Error('POSTGRES_URL is not set');
  }
  return drizzleNode(new Pool({ connectionString }), { schema });
}

export const db = createDatabase();

/** The transaction handle Drizzle passes to a `transaction()` callback. */
type DrizzleTx = Parameters<Parameters<Database['transaction']>[0]>[0];

/**
 * Run `fn` inside a **real** database transaction.
 *
 * This indirection exists because of a sharp edge in the serverless driver: the
 * module-level `sql` from `@vercel/postgres` is a connection *pool* used in
 * one-shot HTTP mode. Drizzle's `db.transaction()` only pins a single connection
 * when its client is `instanceof VercelPool`, and the exported `sql` is a lazy
 * proxy for which that check is `false`. The result is that `BEGIN`/`COMMIT` and
 * the statements between them scatter across different pooled connections —
 * providing **no atomicity**. We therefore explicitly acquire one pooled
 * connection (`sql.connect()`) and run the whole transaction on it.
 *
 * On node-postgres (local/CI) the `pg.Pool` already pins a client per
 * transaction, so we defer to `db.transaction` directly.
 */
export async function transaction<T>(fn: (tx: DrizzleTx) => Promise<T>): Promise<T> {
  if (process.env.VERCEL) {
    const client = await sql.connect();
    try {
      const txDb = drizzleVercel(client, { schema }) as unknown as Database;
      return await txDb.transaction(fn);
    } finally {
      client.release();
    }
  }
  return db.transaction(fn);
}

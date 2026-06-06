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

import 'server-only';

import { sql } from '@vercel/postgres';
import { drizzle } from 'drizzle-orm/vercel-postgres';

import { schema } from './schema';

/**
 * Singleton Drizzle client bound to Vercel Postgres.
 *
 * - `server-only` makes any accidental import from a Client Component a *build*
 *   error, so credentials and query logic can never leak into the browser bundle.
 * - The underlying `@vercel/postgres` `sql` client is lazy: it reads
 *   `POSTGRES_URL` from the environment and connects on first query, so simply
 *   importing this module (e.g. in tooling or tests that mock it) is side-effect
 *   free.
 * - Passing `{ schema }` enables Drizzle's relational query API (`db.query.*`).
 */
export const db = drizzle(sql, { schema });

export type Database = typeof db;

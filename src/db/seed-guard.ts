/**
 * Guard for the destructive, local-only seed script.
 *
 * `seed.ts` deletes every row in `talents`/`streams`/`stream_participants` before
 * repopulating from the fixture, so it must only ever run against a local Postgres.
 * This guard lives in its own module (not inline in `seed.ts`) so it can be unit
 * tested — importing `seed.ts` would run `seed()` as a side effect and wipe the DB.
 */
const LOCAL_DB_HOSTS: ReadonlySet<string> = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

/**
 * Throw unless `connectionString` points at a local database and we are not running
 * in production. Refuses if `nodeEnv === 'production'` or the host is anything but
 * localhost — which is exactly what the production Neon connection string is.
 * GitHub Actions maps its Postgres service to `localhost`, so CI is unaffected.
 *
 * `nodeEnv` is a parameter (defaulting to `process.env.NODE_ENV`) purely so the
 * check is deterministically testable.
 */
export function assertLocalSeedTarget(
  connectionString: string | undefined,
  nodeEnv: string | undefined = process.env.NODE_ENV,
): void {
  if (nodeEnv === 'production') {
    throw new Error(
      'Refusing to seed: NODE_ENV=production. seed.ts wipes tables and must never run against production.',
    );
  }
  if (!connectionString) {
    throw new Error('Refusing to seed: POSTGRES_URL is not set.');
  }
  let host: string;
  try {
    host = new URL(connectionString).hostname;
  } catch {
    throw new Error('Refusing to seed: POSTGRES_URL is unparseable.');
  }
  if (!LOCAL_DB_HOSTS.has(host)) {
    throw new Error(
      `Refusing to seed: target host "${host}" is not local. seed.ts wipes and repopulates ` +
        'tables and must only run against a local database (localhost/127.0.0.1). For production, ' +
        'backfill with a non-destructive UPDATE (src/scripts/backfill-name-jp.ts), never a seed.',
    );
  }
}

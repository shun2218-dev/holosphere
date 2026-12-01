/**
 * Shared helpers for the operator database scripts in this folder
 * (`copy-local-to-prod`, `copy-prod-to-local`, `backfill-name-jp`, `sync-roster`).
 *
 * Deliberately kept out of `src/db` (the production code path): these read
 * operator env files off disk and connect to arbitrary databases, which the app
 * itself must never do. The production seed guard (`src/db/seed-guard.ts`) keeps
 * its own copy of the local-host check on purpose, so production code never has
 * to import from `src/scripts`.
 */
import { readFileSync } from 'node:fs';
import { parse } from 'dotenv';

/** Hosts treated as a local database. */
const LOCAL_DB_HOSTS: ReadonlySet<string> = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

/**
 * True only when `connectionString` points at a local Postgres
 * (localhost / 127.0.0.1 / ::1). A hostless or unparseable URL is treated as NOT
 * local — fail safe, so guards built on this refuse rather than allow. The host
 * is taken from the parsed URL authority, so a "localhost" appearing in the
 * path or credentials can't make a remote target look local.
 */
export function isLocalHost(connectionString: string): boolean {
  try {
    return LOCAL_DB_HOSTS.has(new URL(connectionString).hostname);
  } catch {
    return false;
  }
}

/**
 * Whether dotenv cut this value at a "#", so that the rest, such as the real host,
 * is missing. It ends an unquoted value at the first "#". Only a "#" after
 * whitespace clearly starts a comment, so this hides every other "#", lets dotenv
 * parse the text again, and compares the two values.
 */
function isCutAtHash(text: string, name: string, value: string): boolean {
  const full = (parse(text.replace(/(?<=\S)#/g, '\0'))[name] ?? '').replaceAll('\0', '#');
  // `"value"#comment` wasn't cut. The second time, dotenv just keeps its quotes.
  return full !== value && !full.slice(1).startsWith(value);
}

/**
 * Read one env file (without touching `process.env`) and pick a Postgres URL.
 * When `preferNonPooling` is set, the direct/non-pooling endpoint is preferred
 * (better for long-running migrations/copies); otherwise the pooled `POSTGRES_URL`.
 * Throws if dotenv cut that URL at a "#", without showing any of it.
 */
export function urlFromEnvFile(path: string, preferNonPooling = false): string {
  let text: string;
  try {
    text = readFileSync(path, 'utf8');
  } catch (error) {
    throw new Error(
      `Could not read env file "${path}": ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  const env = parse(text);
  const direct = preferNonPooling ? ['POSTGRES_URL_NON_POOLING', 'DATABASE_URL_UNPOOLED'] : [];
  const name = [...direct, 'POSTGRES_URL'].find((key) => env[key]);
  if (!name) throw new Error(`No POSTGRES_URL found in "${path}"`);
  if (isCutAtHash(text, name, env[name])) {
    throw new Error(
      `${name} in "${path}" is cut off at a "#". Put the whole value in quotes, and URL-encode ` +
        'the password ("#" is "%23"). Put a space before any comment.',
    );
  }
  return env[name].trim();
}

/** "host:port/db" for logging — never the credentials. */
export function describe(url: string): string {
  try {
    const parsed = new URL(url);
    return `${parsed.hostname}:${parsed.port || '5432'}${parsed.pathname}`;
  } catch {
    return '<unparseable url>';
  }
}

/**
 * Guard for scripts that must only ever WRITE to a local database (e.g.
 * `copy-prod-to-local`): reading from a remote source is fine, but a remote write
 * target is forbidden. Throws unless the target host is local.
 */
export function assertLocalTarget(url: string): void {
  if (isLocalHost(url)) return;
  let host = '<unparseable>';
  try {
    host = new URL(url).hostname || '<empty>';
  } catch {
    /* keep the placeholder */
  }
  throw new Error(
    `Refusing to write: target host "${host}" is not local. ` +
      'This script only ever writes to a local database (localhost/127.0.0.1). ' +
      'If you meant to copy local→prod, use copy-local-to-prod.ts instead.',
  );
}

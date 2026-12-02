import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { assertLocalTarget, describe as describeUrl, isLocalHost, urlFromEnvFile } from './_db-env';

const LOCAL = 'postgres://postgres:postgres@localhost:5432/holosphere';
const LOCAL_IP = 'postgres://u:p@127.0.0.1:5432/db';
const LOCAL_IPV6 = 'postgres://u:p@[::1]:5432/db';
const PROD = 'postgres://user:pw@ep-royal-paper.ap-southeast-1.aws.neon.tech:5432/neondb';

describe('isLocalHost', () => {
  it('accepts localhost, 127.0.0.1, and ::1', () => {
    expect(isLocalHost(LOCAL)).toBe(true);
    expect(isLocalHost(LOCAL_IP)).toBe(true);
    expect(isLocalHost(LOCAL_IPV6)).toBe(true);
  });

  it('rejects a remote / production host', () => {
    expect(isLocalHost(PROD)).toBe(false);
    expect(isLocalHost('postgres://u:p@db.internal.example.com:5432/x')).toBe(false);
  });

  it('rejects a hostless or unparseable connection string (fail safe)', () => {
    expect(isLocalHost('not-a-url')).toBe(false);
    expect(isLocalHost('postgres:///db')).toBe(false);
    expect(isLocalHost('')).toBe(false);
  });

  it('is not fooled by "localhost" in the credentials or path of a remote host', () => {
    expect(isLocalHost('postgres://localhost:pw@evil.example.com:5432/db')).toBe(false);
    expect(isLocalHost('postgres://u:p@example.com:5432/localhost')).toBe(false);
  });
});

describe('assertLocalTarget', () => {
  it('passes for a local target', () => {
    expect(() => assertLocalTarget(LOCAL)).not.toThrow();
    expect(() => assertLocalTarget(LOCAL_IPV6)).not.toThrow();
  });

  it('throws for a non-local target', () => {
    expect(() => assertLocalTarget(PROD)).toThrow(/not local/);
  });

  it('throws for an unparseable target', () => {
    expect(() => assertLocalTarget('not-a-url')).toThrow(/not local/);
  });
});

describe('describe', () => {
  it('renders host:port/db and never the credentials', () => {
    expect(describeUrl(LOCAL)).toBe('localhost:5432/holosphere');
    expect(describeUrl(LOCAL)).not.toContain('postgres:postgres');
  });

  it('defaults the port to 5432 when absent', () => {
    expect(describeUrl('postgres://u:p@localhost/holosphere')).toBe('localhost:5432/holosphere');
  });

  it('returns a placeholder for an unparseable url', () => {
    expect(describeUrl('not-a-url')).toBe('<unparseable url>');
  });
});

describe('urlFromEnvFile', () => {
  it('throws a clear error when the env file cannot be read', () => {
    expect(() => urlFromEnvFile('/definitely/not/here.env')).toThrow(/Could not read env file/);
  });

  // Every value is invented, and nothing connects.
  let dir: string;
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'db-env-'));
  });
  afterAll(() => rmSync(dir, { recursive: true }));
  const read = (text: string, preferNonPooling = false) => {
    const file = join(dir, 'test.env');
    writeFileSync(file, text);
    return urlFromEnvFile(file, preferNonPooling);
  };

  const CUT = 'postgres://admin:7391/hunter';
  const FULL = `${CUT}#x@h.invalid/app`;

  it.each([
    ['an unquoted value', `POSTGRES_URL=${FULL}`],
    ['"export" and spaces', `export POSTGRES_URL = ${FULL}`],
    ['a colon', `POSTGRES_URL: ${FULL}`],
    ['CRLF', `A=1\r\nPOSTGRES_URL=${FULL}\r\nB=2\r\n`],
    ['a comment with no space before it', `POSTGRES_URL=${CUT}# note`],
    ['a value that ends with a quote', `POSTGRES_URL=${CUT}'#x@h.invalid/app`],
    ['an unclosed quote', `POSTGRES_URL="${FULL}`],
    ['a quote inside the same quotes', "POSTGRES_URL='postgres://admin:73'91/hunter#x@h.invalid'"],
    ["'# inside single quotes", `POSTGRES_URL='${CUT}'#x@h.invalid/app'`],
    ['the last of two values', `POSTGRES_URL=${CUT}\nPOSTGRES_URL=${FULL}`],
    ['a value after a line with another "#"', `OTHER="a#b"\nPOSTGRES_URL=${FULL}`],
  ])('stops when a "#" cuts %s, without showing any of it', (_, text) => {
    expect(() => read(text)).toThrow(/^POSTGRES_URL in .* is cut off at a "#"\. .*quotes.*URL-enc/);
    expect(() => read(text)).not.toThrow(/postgres:|admin|7391|hunter|invalid|note/);
  });

  it.each([
    ['an unquoted value', `POSTGRES_URL=${CUT}`, CUT],
    ['a comment after a space', `POSTGRES_URL=${CUT} # note #2, it's "fine"#3`, CUT],
    ['a comment after a tab', `POSTGRES_URL=${CUT}\t#note`, CUT],
    ['"#" in double quotes', `POSTGRES_URL="${FULL}"`, FULL],
    ['"#" in single quotes', `POSTGRES_URL='${FULL}'`, FULL],
    ['"#" in backticks', `POSTGRES_URL=\`${FULL}\``, FULL],
    ['"#" in quotes, then a comment', `POSTGRES_URL="${FULL}" # note#1`, FULL],
    ['quotes, then a comment', `POSTGRES_URL="${CUT}" # note`, CUT],
    ['quotes, then a comment with no space', `POSTGRES_URL="${CUT}"#note`, CUT],
    ['CRLF and a comment', `export POSTGRES_URL='${CUT}' # note\r\nA=1\r\n`, CUT],
    ['an earlier value that was cut', `POSTGRES_URL=${FULL}\nPOSTGRES_URL=${CUT}`, CUT],
    ['a commented-out value', `# POSTGRES_URL=${FULL}\nPOSTGRES_URL=${CUT}`, CUT],
    ['another variable that was cut', `OTHER=${FULL}\nPOSTGRES_URL=${CUT}`, CUT],
  ])('reads a file with %s', (_, text, url) => {
    expect(read(text)).toBe(url);
  });

  it.each([
    'POSTGRES_URL_NON_POOLING',
    'DATABASE_URL_UNPOOLED',
  ])('checks %s only when it is the one used', (name) => {
    const text = `${name}=${FULL}\nPOSTGRES_URL=${LOCAL}`;
    expect(() => read(text, true)).toThrow(new RegExp(`^${name} in .* is cut off`));
    expect(() => read(text, true)).not.toThrow(/postgres:|admin|7391|hunter|invalid/);
    expect(read(text)).toBe(LOCAL);
    expect(read(`${name}="${FULL}"\nPOSTGRES_URL=${LOCAL}#x`, true)).toBe(FULL);
  });

  it('keeps the order of the three variables', () => {
    const all = 'POSTGRES_URL=a\nDATABASE_URL_UNPOOLED=b\nPOSTGRES_URL_NON_POOLING=c';
    expect([read(all), read(all, true)]).toEqual(['a', 'c']);
    expect(read(all.replace('=c', '='), true)).toBe('b');
    expect(() => read('POSTGRES_URL= # none')).toThrow(/No POSTGRES_URL found/);
  });
});

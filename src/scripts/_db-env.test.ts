import { describe, expect, it } from 'vitest';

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
});

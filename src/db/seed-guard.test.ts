import { describe, expect, it } from 'vitest';

import { assertLocalSeedTarget } from './seed-guard';

const LOCAL = 'postgres://postgres:postgres@localhost:5432/holosphere';
const PROD = 'postgres://user:pw@ep-royal-paper.ap-southeast-1.aws.neon.tech:5432/neondb';

describe('assertLocalSeedTarget', () => {
  it('allows a localhost target when not in production', () => {
    expect(() => assertLocalSeedTarget(LOCAL, 'development')).not.toThrow();
    expect(() => assertLocalSeedTarget('postgres://u:p@127.0.0.1:5432/db', 'test')).not.toThrow();
  });

  it('refuses when NODE_ENV is production, even with a local URL', () => {
    expect(() => assertLocalSeedTarget(LOCAL, 'production')).toThrow(/NODE_ENV=production/);
  });

  it('refuses a non-local (production) host', () => {
    expect(() => assertLocalSeedTarget(PROD, 'development')).toThrow(/is not local/);
  });

  it('refuses when the connection string is missing', () => {
    expect(() => assertLocalSeedTarget(undefined, 'development')).toThrow(
      /POSTGRES_URL is not set/,
    );
  });

  it('refuses an unparseable connection string', () => {
    expect(() => assertLocalSeedTarget('not-a-url', 'development')).toThrow(/unparseable/);
  });
});

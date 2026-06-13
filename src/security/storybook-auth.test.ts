import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { isStorybookAuthorized } from './storybook-auth';

/** Build an `Authorization: Basic <base64(user:pass)>` header value. */
const basicHeader = (user: string, pass: string) =>
  `Basic ${Buffer.from(`${user}:${pass}`, 'utf8').toString('base64')}`;

/** A bare `/storybook` request, optionally carrying an `Authorization` header. */
const requestWith = (authorization?: string) =>
  new Request(
    'http://localhost/storybook',
    authorization ? { headers: { authorization } } : undefined,
  );

const USER = 'designer';
const PASS = 'sb-secret';

beforeEach(() => {
  // Spy on warn so the fail-closed log doesn't clutter the test output.
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('isStorybookAuthorized — configuration gating', () => {
  it('fails closed in production when no credentials are configured', () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('STORYBOOK_BASIC_AUTH_USER', undefined);
    vi.stubEnv('STORYBOOK_BASIC_AUTH_PASSWORD', undefined);

    expect(isStorybookAuthorized(requestWith(basicHeader(USER, PASS)))).toBe(false);
    expect(console.warn).toHaveBeenCalledOnce();
  });

  it('opens the gate in local dev when fully unconfigured (no env vars)', () => {
    vi.stubEnv('NODE_ENV', 'development');
    vi.stubEnv('STORYBOOK_BASIC_AUTH_USER', undefined);
    vi.stubEnv('STORYBOOK_BASIC_AUTH_PASSWORD', undefined);

    // No Authorization header at all, yet the unconfigured dev gate lets it pass.
    expect(isStorybookAuthorized(requestWith())).toBe(true);
    expect(console.warn).not.toHaveBeenCalled();
  });

  it('fails closed when only partially configured, even in dev', () => {
    vi.stubEnv('NODE_ENV', 'development');
    vi.stubEnv('STORYBOOK_BASIC_AUTH_USER', USER);
    vi.stubEnv('STORYBOOK_BASIC_AUTH_PASSWORD', undefined);

    expect(isStorybookAuthorized(requestWith(basicHeader(USER, PASS)))).toBe(false);
    expect(console.warn).toHaveBeenCalledOnce();
  });
});

describe('isStorybookAuthorized — credential validation (configured)', () => {
  beforeEach(() => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('STORYBOOK_BASIC_AUTH_USER', USER);
    vi.stubEnv('STORYBOOK_BASIC_AUTH_PASSWORD', PASS);
  });

  it('rejects a request with no Authorization header', () => {
    expect(isStorybookAuthorized(requestWith())).toBe(false);
  });

  it('rejects a non-Basic Authorization scheme', () => {
    expect(isStorybookAuthorized(requestWith(`Bearer ${PASS}`))).toBe(false);
  });

  it('rejects a malformed credential with no colon separator', () => {
    const noColon = `Basic ${Buffer.from('nopassword', 'utf8').toString('base64')}`;
    expect(isStorybookAuthorized(requestWith(noColon))).toBe(false);
  });

  it('rejects a wrong username', () => {
    expect(isStorybookAuthorized(requestWith(basicHeader('intruder', PASS)))).toBe(false);
  });

  it('rejects a wrong password', () => {
    expect(isStorybookAuthorized(requestWith(basicHeader(USER, 'wrong')))).toBe(false);
  });

  it('accepts the exact configured credentials', () => {
    expect(isStorybookAuthorized(requestWith(basicHeader(USER, PASS)))).toBe(true);
  });

  it('accepts a password containing colons (split on the first colon only)', () => {
    const colonPass = 'a:b:c';
    vi.stubEnv('STORYBOOK_BASIC_AUTH_PASSWORD', colonPass);
    expect(isStorybookAuthorized(requestWith(basicHeader(USER, colonPass)))).toBe(true);
  });
});

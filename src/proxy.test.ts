import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { proxy } from './proxy';

const USER = 'designer';
const PASS = 'sb-secret';
const basicHeader = (user: string, pass: string) =>
  `Basic ${Buffer.from(`${user}:${pass}`, 'utf8').toString('base64')}`;

const request = (path: string, headers?: Record<string, string>) =>
  new NextRequest(`http://localhost${path}`, headers ? { headers } : undefined);

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('proxy — Storybook Basic Auth gate', () => {
  beforeEach(() => {
    // Configure the gate so it is active regardless of NODE_ENV.
    vi.stubEnv('STORYBOOK_BASIC_AUTH_USER', USER);
    vi.stubEnv('STORYBOOK_BASIC_AUTH_PASSWORD', PASS);
  });

  it('challenges an unauthenticated /storybook request with a 401', () => {
    const res = proxy(request('/storybook'));

    expect(res?.status).toBe(401);
    expect(res?.headers.get('www-authenticate')).toContain('Basic realm="HoloSphere Storybook"');
    expect(res?.headers.get('cache-control')).toBe('no-store');
  });

  it('gates deep-linked Storybook assets, not just the index', () => {
    const res = proxy(request('/storybook/assets/main.js'));
    expect(res?.status).toBe(401);
  });

  it('lets an authenticated request fall through to the static file', () => {
    const res = proxy(request('/storybook', { authorization: basicHeader(USER, PASS) }));
    // `undefined` = no response produced → Next serves the matched static asset.
    expect(res).toBeUndefined();
  });

  it('rejects wrong credentials with a 401 (no redirect)', () => {
    const res = proxy(request('/storybook', { authorization: basicHeader(USER, 'nope') }));
    expect(res?.status).toBe(401);
  });

  it('never locale-redirects /storybook (gate runs before locale logic)', () => {
    const authed = proxy(request('/storybook', { authorization: basicHeader(USER, PASS) }));
    const unauthed = proxy(request('/storybook'));

    // Authenticated → pass-through (not a 307 to /en/storybook).
    expect(authed).toBeUndefined();
    // Unauthenticated → 401 challenge (not a 307 to /en/storybook).
    expect(unauthed?.status).toBe(401);
  });
});

describe('proxy — locale routing is unchanged', () => {
  it('redirects a locale-less path to the default locale', () => {
    const res = proxy(request('/analytics'));

    expect(res?.status).toBe(307);
    expect(res?.headers.get('location')).toBe('http://localhost/en/analytics');
  });

  it('honors the Accept-Language header when negotiating', () => {
    const res = proxy(request('/analytics', { 'accept-language': 'ja,en;q=0.8' }));
    expect(res?.headers.get('location')).toBe('http://localhost/ja/analytics');
  });

  it('honors an explicit NEXT_LOCALE cookie over the header', () => {
    const req = request('/analytics', { 'accept-language': 'en' });
    req.cookies.set('NEXT_LOCALE', 'ja');

    const res = proxy(req);
    expect(res?.headers.get('location')).toBe('http://localhost/ja/analytics');
  });

  it('passes through an already locale-prefixed path', () => {
    expect(proxy(request('/en'))).toBeUndefined();
    expect(proxy(request('/ja/analytics'))).toBeUndefined();
  });
});

describe('retired /{lang}/music/talents/{id}', () => {
  it('308s to the talent’s music sub-view at the HTTP level', () => {
    const res = proxy(request('/en/music/talents/sora'));
    expect(res?.status).toBe(308);
    expect(res?.headers.get('location')).toBe('http://localhost/en/talents/sora/music');
  });

  it('keeps the query string — a shared filtered view must not reset', () => {
    const res = proxy(request('/ja/music/talents/sora?type=cover&page=2'));
    expect(res?.headers.get('location')).toBe(
      'http://localhost/ja/talents/sora/music?type=cover&page=2',
    );
  });

  it('re-emits a percent-encoded id exactly as it arrived', () => {
    const res = proxy(request('/en/music/talents/a%20b'));
    expect(res?.headers.get('location')).toBe('http://localhost/en/talents/a%20b/music');
  });

  it('tolerates a trailing slash', () => {
    expect(proxy(request('/en/music/talents/sora/'))?.status).toBe(308);
  });

  it('leaves the surviving music routes alone', () => {
    expect(proxy(request('/en/music'))).toBeUndefined();
    expect(proxy(request('/en/music/songs'))).toBeUndefined();
    expect(proxy(request('/en/music/songs/phony'))).toBeUndefined();
    // Not the retired shape: an extra segment below the talent.
    expect(proxy(request('/en/music/talents/sora/extra'))).toBeUndefined();
  });
});

describe('two talents the other way round, /{lang}/talents/{b}/with/{a} (#400)', () => {
  it('308s to the one order at the HTTP level', () => {
    const res = proxy(request('/ja/talents/miko/with/hoshimachi-suisei'));
    expect(res?.status).toBe(308);
    expect(res?.headers.get('location')).toBe(
      'http://localhost/ja/talents/hoshimachi-suisei/with/miko',
    );
  });

  it('keeps the query string', () => {
    const res = proxy(request('/en/talents/pekora/with/marine?host=pekora&page=2'));
    expect(res?.headers.get('location')).toBe(
      'http://localhost/en/talents/marine/with/pekora?host=pekora&page=2',
    );
  });

  it('leaves the canonical order, the same id twice and undecodable ids to the page', () => {
    expect(proxy(request('/en/talents/marine/with/pekora'))).toBeUndefined();
    expect(proxy(request('/en/talents/marine/with/marine'))).toBeUndefined();
    expect(proxy(request('/en/talents/%E0%A4%A/with/marine'))).toBeUndefined();
    expect(proxy(request('/en/talents/pekora/with/marine/extra'))).toBeUndefined();
  });
});

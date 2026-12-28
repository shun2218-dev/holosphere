import { unstable_doesMiddlewareMatch } from 'next/experimental/testing/server';
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { songKeyFromTag, songKeySegment } from '@/domain/song/song-key';
import { SYNONYM_GROUPS } from '@/ingestion/tags';

import { config, proxy } from './proxy';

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

describe('a song link with an encoded % from before #352', () => {
  it('308s to the ~25 address, which Next can route', () => {
    const res = proxy(request('/ja/music/songs/100%25-love?sort=views'));
    expect(res?.status).toBe(308);
    expect(res?.headers.get('location')).toBe(
      'http://localhost/ja/music/songs/100~25-love?sort=views',
    );
  });

  it('reads a ~ in the old link as itself', () => {
    const res = proxy(request('/en/music/songs/~25%25'));
    expect(res?.headers.get('location')).toBe('http://localhost/en/music/songs/~7E25~25');
  });

  it('leaves every other song link alone', () => {
    expect(proxy(request('/ja/music/songs/100~25-love'))).toBeUndefined();
    expect(proxy(request('/ja/music/songs/%E3%83%95%E3%82%A9%E3%83%8B%E3%82%A4'))).toBeUndefined();
    expect(proxy(request('/ja/music/songs/a~b'))).toBeUndefined();
  });
});

describe('another spelling of a known tag (#383)', () => {
  it('308s to the canonical spelling, keeping the query string', () => {
    const res = proxy(request('/ja/tags/%E3%83%86%E3%83%88%E3%83%AA%E3%82%B999?x=1'));
    expect(res?.status).toBe(308);
    expect(res?.headers.get('location')).toBe('http://localhost/ja/tags/Tetris%2099?x=1');
  });

  it('folds case, spacing and the curated year variant', () => {
    expect(proxy(request('/en/tags/tetris99'))?.headers.get('location')).toBe(
      'http://localhost/en/tags/Tetris%2099',
    );
    expect(proxy(request('/en/tags/Corpse%20Party%20(2021)'))?.headers.get('location')).toBe(
      'http://localhost/en/tags/Corpse%20Party',
    );
  });

  it('leaves the canonical spelling and every tag outside the seed alone', () => {
    expect(proxy(request('/ja/tags/Tetris%2099'))).toBeUndefined();
    expect(proxy(request('/ja/tags/Tetris%20Effect'))).toBeUndefined();
    expect(proxy(request('/ja/tags/Corpse%20Party%202'))).toBeUndefined();
    expect(proxy(request('/ja/tags/Prey%20(2017)'))).toBeUndefined();
    expect(proxy(request('/ja/tags'))).toBeUndefined();
    // Not a locale: only the locale redirect.
    expect(proxy(request('/fr/tags/tetris99'))?.headers.get('location')).toBe(
      'http://localhost/en/fr/tags/tetris99',
    );
    expect(proxy(request('/ja/tags/%E0%A4'))).toBeUndefined(); // malformed: left to the page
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
    expect(proxy(request('/en/music/songs/stellar-stellar'))).toBeUndefined();
    // Not the retired shape: an extra segment below the talent.
    expect(proxy(request('/en/music/talents/sora/extra'))).toBeUndefined();
  });
});

describe('two talents’ page, /{lang}/talents/{a}/with/{b} (#400)', () => {
  // Either order is a page of its own: the first is whose page you came from.
  it('passes both orders through, with no redirect', () => {
    expect(proxy(request('/ja/talents/miko/with/hoshimachi-suisei'))).toBeUndefined();
    expect(proxy(request('/ja/talents/hoshimachi-suisei/with/miko'))).toBeUndefined();
    expect(proxy(request('/en/talents/pekora/with/marine?host=pekora&page=2'))).toBeUndefined();
  });
});

describe('proxy — matcher', () => {
  const runs = (url: string) => unstable_doesMiddlewareMatch({ config, url });

  it('skips the root brand files (#439)', () => {
    for (const url of ['/favicon.ico', '/icon.svg', '/apple-icon.png', '/icon.svg?icon.abc.svg']) {
      expect(runs(url)).toBe(false);
    }
  });

  it('still runs on paths that only look like them, so they get the locale redirect', () => {
    for (const url of ['/iconXsvg', '/icon.svgz', '/apple-icon.png-old', '/apple-iconXpng']) {
      expect(runs(url)).toBe(true);
    }
  });

  it('skips llms.txt, matched exactly (#454)', () => {
    expect(runs('/llms.txt')).toBe(false);
    for (const url of ['/llmsXtxt', '/llms.txt.bak', '/llms.txtx', '/llms.txt/foo']) {
      expect(runs(url)).toBe(true);
    }
  });

  it('skips the web manifest and its icons, matched exactly (#454)', () => {
    for (const url of [
      '/manifest.webmanifest',
      '/icon-192.png',
      '/icon-512.png',
      '/icon-maskable-512.png',
    ]) {
      expect(runs(url)).toBe(false);
    }
    for (const url of [
      '/manifestXwebmanifest',
      '/manifest.webmanifest.bak',
      '/manifest.webmanifest/foo',
      '/icon-192Xpng',
      '/icon-512.png-old',
      '/icon-maskable-512.pngx',
    ]) {
      expect(runs(url)).toBe(true);
    }
  });

  it('still runs on the pages', () => {
    for (const url of ['/', '/ja', '/ja/talents', '/xx']) expect(runs(url)).toBe(true);
  });
});

describe('another spelling of a known song (#200, #618)', () => {
  const songUrl = (key: string) => `/ja/music/songs/${encodeURIComponent(key)}`;

  it("answers with a 308 to the song's own key, keeping the query", () => {
    const res = proxy(request('/ja/music/songs/phony?sort=views'));
    expect(res?.status).toBe(308);
    expect(res?.headers.get('location')).toBe(`http://localhost${songUrl('フォニイ')}?sort=views`);
  });

  it("leaves a song's own key, an unknown key and a malformed one to the page", () => {
    expect(proxy(request(songUrl('フォニイ')))).toBeUndefined();
    expect(proxy(request('/ja/music/songs/no-such-song'))).toBeUndefined();
    expect(proxy(request('/ja/music/songs/%E0%A4'))).toBeUndefined();
  });

  it('leaves an unsupported locale to the locale redirect', () => {
    expect(proxy(request('/fr/music/songs/phony'))?.headers.get('location')).toBe(
      'http://localhost/en/fr/music/songs/phony',
    );
  });

  it('never redirects twice', () => {
    let redirects = 0;
    for (const { canonical, aliases } of SYNONYM_GROUPS) {
      for (const tag of [canonical, ...aliases]) {
        const key = songKeyFromTag(tag);
        const location = proxy(request(`/ja/music/songs/${songKeySegment(key)}`))?.headers.get(
          'location',
        );
        if (!location) continue;
        redirects += 1;
        const { pathname } = new URL(location);
        expect(proxy(request(pathname)), `${tag} → ${pathname}`).toBeUndefined();
      }
    }
    expect(redirects).toBeGreaterThan(0);
  });
});

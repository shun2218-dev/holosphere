import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';

import { songKeySegment, tagFromSongKey } from '@/domain/song/song-key';
import { tagFromParam, tagSegment } from '@/domain/tag/tag-url';
import { DEFAULT_LOCALE, isLocale, LOCALES, type Locale } from '@/i18n/config';
import { canonicalSongKeyRedirect, canonicalTagRedirect } from '@/ingestion/tags';
import { isStorybookAuthorized, STORYBOOK_BASIC_AUTH_REALM } from '@/security/storybook-auth';

/**
 * The single project proxy (Next.js 16's renamed Middleware — see
 * node_modules/next/dist/docs/.../proxy.md; only one proxy file is allowed). It
 * composes two concerns that run before rendering:
 *
 *  1. A Basic Auth gate for the static Storybook under `/storybook` (see
 *     `src/security/storybook-auth.ts` and `docs/ARCHITECTURE.md` §5).
 *  2. Locale routing: inspect the cookie + `Accept-Language` header to redirect
 *     locale-less paths to a prefixed one (`/` -> `/en`).
 *
 * Neither touches the database, so the proxy adds no per-request data load; the
 * `[lang]` pages are still statically prerendered and served from the `use cache`
 * layer. Proxy defaults to the Node.js runtime in Next 16, so the auth gate can
 * use `node:crypto` constant-time compares.
 */

const LOCALE_COOKIE = 'NEXT_LOCALE';

/**
 * `/{lang}/music/talents/{talentId}` — the pre-v1.18.0 address of a talent's
 * music page. The id is captured raw (still percent-encoded) so it is re-emitted
 * exactly as it arrived.
 */
const LEGACY_TALENT_MUSIC = /^\/([a-z]{2})\/music\/talents\/([^/]+)\/?$/;

/**
 * `/{lang}/music/songs/{key}` whose key has an encoded `%` (`%25`): the address
 * songs with a `%` in their name had before #352. Next answers it with a 500
 * before the page runs, so it is moved to the `~25` form here.
 */
const SONG_WITH_ENCODED_PERCENT = /^\/([a-z]{2})\/music\/songs\/([^/]*%25[^/]*)$/;

/** `/{lang}/music/songs/{key}` — one song's page; the key is captured raw (still encoded). */
const SONG_VIEW = /^\/([a-z]{2})\/music\/songs\/([^/]+)\/?$/;

/** `/{lang}/tags/{tag}` — one tag's view; the tag is captured raw (still encoded). */
const TAG_VIEW = /^\/([a-z]{2})\/tags\/([^/]+)\/?$/;

/**
 * Pick the best supported locale from an `Accept-Language` header. A tiny
 * hand-rolled negotiator (no extra runtime deps): split on commas, read the
 * `;q=` quality weights, sort, and match on the primary subtag (`en-US` -> `en`).
 */
function localeFromAcceptLanguage(header: string | null): Locale {
  if (!header) return DEFAULT_LOCALE;

  const ranked = header
    .split(',')
    .map((part) => {
      const [tag, ...params] = part.trim().split(';');
      const q = params.find((p) => p.startsWith('q='));
      return { tag: tag.toLowerCase(), q: q ? Number.parseFloat(q.slice(2)) : 1 };
    })
    .filter((entry) => entry.tag && !Number.isNaN(entry.q))
    .sort((a, b) => b.q - a.q);

  for (const { tag } of ranked) {
    const primary = tag.split('-')[0];
    if (isLocale(primary)) return primary;
  }
  return DEFAULT_LOCALE;
}

/** Cookie preference wins (an explicit choice); otherwise negotiate the header. */
function resolveLocale(request: NextRequest): Locale {
  const cookie = request.cookies.get(LOCALE_COOKIE)?.value;
  if (cookie && isLocale(cookie)) return cookie;
  return localeFromAcceptLanguage(request.headers.get('accept-language'));
}

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // 1. Storybook gate — handled BEFORE locale logic so `/storybook` URLs are
  //    never rewritten to `/{locale}/storybook`. The matcher already covers
  //    `/storybook/**` (and the assets under `public/storybook/**`), so the gate
  //    protects every Storybook asset and cannot be bypassed by deep-linking one.
  if (pathname === '/storybook' || pathname.startsWith('/storybook/')) {
    if (!isStorybookAuthorized(request)) {
      return new NextResponse('Authentication required.', {
        status: 401,
        headers: {
          'WWW-Authenticate': `Basic realm="${STORYBOOK_BASIC_AUTH_REALM}", charset="UTF-8"`,
          // Never let a shared cache store the challenge or the gated assets.
          'Cache-Control': 'no-store',
        },
      });
    }
    return; // authorized → fall through to the static file in public/storybook
  }

  // 2. Retired URL with a dynamic segment. `/{lang}/music/talents/{id}` moved to
  //    `/{lang}/talents/{id}/music` (#251) and its route file calls
  //    `permanentRedirect`. That is enough for a browser, but NOT at the HTTP
  //    level: the segment is dynamic and has no `generateStaticParams`, so the
  //    request is served a prerendered shell with **200** and the redirect only
  //    lands once the streamed payload arrives. Crawlers and non-JS clients see
  //    the 200 — which defeats the point of a permanent redirect. Emitting it
  //    here, before rendering, makes it a real 308.
  //
  //    The sibling redirects (`/analytics`, `/orbit`) do not need this: their
  //    paths are static, so Next resolves them fully at request time.
  const legacyTalentMusic = LEGACY_TALENT_MUSIC.exec(pathname);
  if (legacyTalentMusic) {
    const [, lang, talentId] = legacyTalentMusic;
    request.nextUrl.pathname = `/${lang}/talents/${talentId}/music`;
    // Search params ride along on `nextUrl`, so a shared filtered view survives.
    return NextResponse.redirect(request.nextUrl, 308);
  }

  // 3. A song link from before #352 with an encoded `%`. Next can't route it (it
  //    decodes the segment twice and fails on the lone `%`), so it never reaches
  //    the page; the new address is the same key written with `~25`.
  const songWithPercent = SONG_WITH_ENCODED_PERCENT.exec(pathname);
  if (songWithPercent) {
    const [, lang, rawKey] = songWithPercent;
    // The old link is a plain `encodeURIComponent`, where a `~` is itself.
    let key: string | null = null;
    try {
      key = decodeURIComponent(rawKey);
    } catch {
      // Malformed: left to Next, as before.
    }
    if (key !== null) {
      request.nextUrl.pathname = `/${lang}/music/songs/${songKeySegment(key)}`;
      return NextResponse.redirect(request.nextUrl, 308);
    }
  }

  // 4. Another spelling of a known song (#200, #618): one song, one public URL. Here for the
  //    same reason as step 2: the page's own redirect depends on the query, so it would only
  //    land after a 200. Whether the song exists isn't known here: if it doesn't, the
  //    address this leads to is the 404.
  const songView = SONG_VIEW.exec(pathname);
  if (songView) {
    const [, lang, rawKey] = songView;
    // Another prefix is no locale: step 6 deals with it.
    const key = isLocale(lang) ? tagFromSongKey(rawKey) : null;
    const canonical = key === null ? null : canonicalSongKeyRedirect(key);
    if (canonical !== null) {
      request.nextUrl.pathname = `/${lang}/music/songs/${songKeySegment(canonical)}`;
      return NextResponse.redirect(request.nextUrl, 308);
    }
  }

  // 5. Another spelling of a known tag (#383): `/tags/テトリス99` shows the same videos as
  //    `/tags/Tetris 99`, so it answers with a 308 to the canonical spelling — one tag, one
  //    public URL. Done here for the same reason as step 2: the segment is dynamic, so a
  //    `permanentRedirect` in the page would only land after a prerendered 200. A tag outside
  //    the curated synonym seed is never redirected.
  const tagView = TAG_VIEW.exec(pathname);
  if (tagView) {
    const [, lang, rawTag] = tagView;
    const tag = isLocale(lang) ? tagFromParam(rawTag) : null;
    const canonical = tag === null ? null : canonicalTagRedirect(tag);
    if (canonical !== null) {
      request.nextUrl.pathname = `/${lang}/tags/${tagSegment(canonical)}`;
      return NextResponse.redirect(request.nextUrl, 308);
    }
  }

  // 6. Locale routing. Already locale-prefixed (`/en`, `/ja/talents`, …)? Pass through.
  const hasLocale = LOCALES.some(
    (locale) => pathname === `/${locale}` || pathname.startsWith(`/${locale}/`),
  );
  if (hasLocale) return;

  const locale = resolveLocale(request);
  request.nextUrl.pathname = `/${locale}${pathname}`;
  // Search params are carried on `nextUrl`, so the redirect preserves them.
  return NextResponse.redirect(request.nextUrl);
}

export const config = {
  // Skip API routes, Next internals, and metadata files; everything else runs the
  // proxy. (See proxy.md "Negative matching".) Note this deliberately still
  // matches `/storybook/**` and the `public/storybook/**` assets it serves, so the
  // Basic Auth gate above covers them — do not add `storybook` to the exclusions.
  // The root icons (#439), `llms.txt`, the web manifest and its icons (#454) are
  // matched exactly (`[.]`, `$`), so `/iconXsvg`, `/apple-icon.png-old` or
  // `/llms.txt.bak` still get the locale redirect (`proxy.test.ts`).
  matcher: [
    '/((?!api|_next/static|_next/image|favicon.ico|icon[.]svg$|apple-icon[.]png$|sitemap.xml|robots.txt|llms[.]txt$|manifest[.]webmanifest$|icon-192[.]png$|icon-512[.]png$|icon-maskable-512[.]png$).*)',
  ],
};

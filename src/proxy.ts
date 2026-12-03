import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';

import { isCanonicalPair } from '@/domain/talent/talent-pair';
import { talentPairPath } from '@/domain/talent/talent-url';
import { DEFAULT_LOCALE, isLocale, LOCALES, type Locale } from '@/i18n/config';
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

/** `/{lang}/talents/{id}/with/{id}` — two talents' page (#400), either way round. */
const SWAPPED_PAIR = /^\/([a-z]{2})\/talents\/([^/]+)\/with\/([^/]+)\/?$/;

/** A path segment as the id it names; null when it can't be decoded. */
function decodeSegment(raw: string): string | null {
  try {
    return decodeURIComponent(raw);
  } catch {
    return null;
  }
}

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

  // 2b. A pair's page with the ids the other way round (#400). Same reason as above:
  //    the segments are dynamic, so only the proxy can make the 308 a real one. The
  //    order needs no database (`canonicalPair`), so it is decided here.
  const swappedPair = SWAPPED_PAIR.exec(pathname);
  if (swappedPair) {
    const [, lang, rawFirst, rawSecond] = swappedPair;
    const first = decodeSegment(rawFirst);
    const second = decodeSegment(rawSecond);
    if (first !== null && second !== null && first !== second && !isCanonicalPair(first, second)) {
      request.nextUrl.pathname = talentPairPath(lang, first, second);
      return NextResponse.redirect(request.nextUrl, 308);
    }
  }

  // 3. Locale routing. Already locale-prefixed (`/en`, `/ja/talents`, …)? Pass through.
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
  matcher: ['/((?!api|_next/static|_next/image|favicon.ico|sitemap.xml|robots.txt).*)'],
};

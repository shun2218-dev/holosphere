import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';

import { DEFAULT_LOCALE, isLocale, LOCALES, type Locale } from '@/i18n/config';

/**
 * Locale-routing proxy (Next.js 16's renamed Middleware — see
 * node_modules/next/dist/docs/.../proxy.md). It runs before rendering and only
 * ever inspects the cookie + `Accept-Language` header to redirect locale-less
 * paths to a prefixed one (`/` -> `/en`). It never touches the database, so it
 * adds no per-request data load; the `[lang]` pages are still statically
 * prerendered and served from the `use cache` layer.
 */

const LOCALE_COOKIE = 'NEXT_LOCALE';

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

  // Already locale-prefixed (`/en`, `/ja/analytics`, …) — let it through.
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
  // Skip API routes, Next internals, and metadata files; everything else gets a
  // locale prefix. (See proxy.md "Negative matching".)
  matcher: ['/((?!api|_next/static|_next/image|favicon.ico|sitemap.xml|robots.txt).*)'],
};

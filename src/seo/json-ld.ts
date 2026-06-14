import type { Locale } from '@/i18n/config';
import { SITE_NAME } from '@/site';

/**
 * Structured data (Schema.org JSON-LD) helpers. A `WebSite` node gives search and
 * AI engines a machine-readable identity for the site — name, canonical URL, and
 * language — independent of the page chrome. Pure + dependency-light so it's
 * unit-testable and safe to import from the (server) root layout.
 */

export interface WebsiteJsonLdInput {
  /** Absolute site origin (trailing slash ok). */
  siteUrl: string;
  /** Active locale — sets `inLanguage` and the localized canonical `url`. */
  locale: Locale;
  /** Site description for the active locale. */
  description: string;
}

/** Build the `WebSite` JSON-LD object for the active locale. */
export function buildWebsiteJsonLd({ siteUrl, locale, description }: WebsiteJsonLdInput) {
  const base = siteUrl.replace(/\/+$/, '');
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: SITE_NAME,
    url: `${base}/${locale}`,
    description,
    inLanguage: locale,
  } as const;
}

/**
 * Serialize JSON-LD for embedding in a `<script type="application/ld+json">`.
 * Escapes `<` so the payload can never close the script element early (the
 * standard guard against breaking out of an inline script).
 */
export function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, '\\u003c');
}

import type { Locale } from '@/i18n/config';
import type { Dictionary } from '@/i18n/types';

import type { Crumb } from './json-ld';

/**
 * Where a page sits, from home down to itself. The page's `Breadcrumb` and its
 * `BreadcrumbList` for search engines both use this one list, so they can't differ (#701).
 */
export function pageTrail(locale: Locale, dict: Dictionary, ...crumbs: Crumb[]): Crumb[] {
  return [{ name: dict.nav.homeCrumb, path: `/${locale}` }, ...crumbs];
}

import { permanentRedirect } from 'next/navigation';

import { talentViewHref } from '@/domain/talent/talent-view';
import { DEFAULT_LOCALE, isLocale } from '@/i18n/config';

interface PageProps {
  params: Promise<{ lang: string }>;
}

/**
 * `/{lang}/analytics` — the old address of the roster's activity dashboard,
 * kept as a **308 redirect** to `/{lang}/talents?view=activity`.
 *
 * The route was named for a purpose rather than an object, which is how six
 * views of the talent roster, two views of tags and a calendar ended up sharing
 * one page. The tag-axis boards moved to `/tags`; the rest is a presentation of
 * the talent collection (`docs/OOUI_MODEL.md` §3.1).
 *
 * Permanent, because the new address is the canonical one now: shared links,
 * search results and the OG cards unfurled from this path keep working, and
 * crawlers consolidate on the collection.
 */
export default async function LegacyAnalyticsPage({ params }: PageProps) {
  const { lang } = await params;
  const locale = isLocale(lang) ? lang : DEFAULT_LOCALE;
  permanentRedirect(talentViewHref(locale, 'activity'));
}

import { permanentRedirect } from 'next/navigation';

import { talentViewHref } from '@/domain/talent/talent-view';
import { DEFAULT_LOCALE, isLocale } from '@/i18n/config';

interface PageProps {
  params: Promise<{ lang: string }>;
}

/**
 * `/{lang}/orbit` — the old address of the collaboration map, kept as a **308
 * redirect** to `/{lang}/talents?view=collab`.
 *
 * The route was named after a visualization. A visualization is a way of
 * looking at an object, so it is a presentation of the talent collection rather
 * than a place of its own (`docs/OOUI_MODEL.md` §3.1).
 */
export default async function LegacyOrbitPage({ params }: PageProps) {
  const { lang } = await params;
  const locale = isLocale(lang) ? lang : DEFAULT_LOCALE;
  permanentRedirect(talentViewHref(locale, 'collab'));
}

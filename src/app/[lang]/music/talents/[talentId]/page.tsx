import { permanentRedirect } from 'next/navigation';
import { Suspense } from 'react';

import { musicTalentPath } from '@/domain/talent/talent-url';
import { DEFAULT_LOCALE, isLocale } from '@/i18n/config';

interface PageProps {
  params: Promise<{ lang: string; talentId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/**
 * `/{lang}/music/talents/[talentId]` — the old address of a talent's music
 * page, kept as a **308 redirect** to `/{lang}/talents/[talentId]/music`.
 *
 * A talent had two single views: this one and `/talents/[talentId]`. One object
 * gets one canonical URL, and its other views hang beneath it
 * (`docs/OOUI_MODEL.md` §3.1) — so the discography moved under the talent
 * rather than living inside the music section.
 *
 * **The HTTP 308 is emitted by `src/proxy.ts`, not here.** This segment is
 * dynamic and has no `generateStaticParams`, so a request is served a
 * prerendered shell with **200** and this redirect only lands once the streamed
 * payload arrives — fine for a browser, useless to a crawler. The proxy matches
 * the path before rendering and emits a real 308. This file remains as the
 * belt-and-braces fallback for any request that reaches it (and as the thing
 * that keeps the route from 404ing if the proxy matcher ever changes).
 *
 * Query state travels with it. The music sub-view has the same `?q= ?type= …`
 * grammar it always had, so dropping the query here would silently reset a
 * shared, filtered view.
 *
 * The params only exist at request time, so the redirect sits under its own
 * `<Suspense>`. It used to lean on `music/loading.tsx`, which now wraps `/music`
 * only (#284).
 */
export default function LegacyTalentMusicPage({ params, searchParams }: PageProps) {
  return (
    <Suspense fallback={null}>
      <LegacyTalentMusicRedirect params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function LegacyTalentMusicRedirect({ params, searchParams }: PageProps): Promise<never> {
  const [{ lang, talentId }, sp] = await Promise.all([params, searchParams]);
  const locale = isLocale(lang) ? lang : DEFAULT_LOCALE;

  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(sp)) {
    if (typeof value === 'string') query.set(key, value);
    else if (Array.isArray(value)) for (const v of value) query.append(key, v);
  }
  const search = query.toString();

  permanentRedirect(
    `${musicTalentPath(locale, decodeURIComponent(talentId))}${search ? `?${search}` : ''}`,
  );
}

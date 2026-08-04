import type { Metadata } from 'next';
import { Suspense } from 'react';

import { SongCard } from '@/components/SongCard/SongCard';
import { Breadcrumb } from '@/components/ui/Breadcrumb/Breadcrumb';
import { Card } from '@/components/ui/Card';
import { PageContainer } from '@/components/ui/PageContainer';
import { PageHeader } from '@/components/ui/PageHeader';
import { getSongCatalog } from '@/db/queries';
import { songHubHref } from '@/domain/song/song-url';
import { songRef } from '@/domain/view/refs';
import { DEFAULT_LOCALE, isLocale, localeAlternates } from '@/i18n/config';
import { getDictionary } from '@/i18n/get-dictionary';
import { fillTemplate } from '@/utils/template';

interface PageProps {
  params: Promise<{ lang: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { lang } = await params;
  const locale = isLocale(lang) ? lang : DEFAULT_LOCALE;
  const dict = await getDictionary(locale);
  return {
    title: dict.songs.title,
    description: dict.songs.intro,
    alternates: localeAlternates(locale, '/music/songs'),
  };
}

/**
 * `/music/songs` — the **Song** collection.
 *
 * Song had a single view (its cover lineage) and no collection: the only way to
 * reach one was to notice a cross-link on a video card. `/music` is the *Video*
 * collection — it lists uploads, with durations and view counts — and the two
 * were conflated down to the component name (`docs/OOUI_MODEL.md` §3.2).
 *
 * Ordering is **most widely covered first**, which ranks a *work* and not a
 * person — the distinction the no-shaming rule turns on (§6.1). No singer is
 * named or ordered here; that is the hub's job, in first-sung order.
 *
 * Reads the nightly-derived `music_songs` summary (no `videos` JSONB, so the
 * payload stays small) through one cached query.
 */
export default async function SongsPage({ params }: PageProps) {
  const { lang } = await params;
  const locale = isLocale(lang) ? lang : DEFAULT_LOCALE;
  const dict = await getDictionary(locale);
  const t = dict.songs;

  return (
    <PageContainer gap="md">
      <Breadcrumb href={`/${locale}/music`} label={t.backToMusic} testId="back-to-music" />
      <PageHeader title={t.title} intro={t.intro} />
      <Suspense
        fallback={
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3" aria-busy="true">
            {['a', 'b', 'c', 'd', 'e', 'f'].map((id) => (
              <div
                key={id}
                className="h-20 animate-pulse rounded-2xl border border-white/10 bg-white/[0.03] motion-reduce:animate-none"
              />
            ))}
          </div>
        }
      >
        <SongCollection lang={locale} />
      </Suspense>
    </PageContainer>
  );
}

async function SongCollection({ lang }: { lang: string }) {
  const locale = isLocale(lang) ? lang : DEFAULT_LOCALE;
  const dict = await getDictionary(locale);
  const t = dict.songs;
  const songs = await getSongCatalog();

  if (songs.length === 0) {
    return (
      <Card as="p" padding="sm" className="text-sm text-white/60" data-testid="songs-empty">
        {t.empty}
      </Card>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-white/50" data-testid="songs-count">
        {fillTemplate(t.countLine, { count: new Intl.NumberFormat(locale).format(songs.length) })}
      </p>
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {songs.map((song) => (
          <li key={song.songKey}>
            <SongCard
              song={songRef(song.songKey, song.displayName, songHubHref(locale, song.songKey))}
              versionCount={song.videoCount}
              singerCount={song.talentCount}
              labels={{ versions: t.versions, singers: t.singers }}
            />
          </li>
        ))}
      </ul>
    </div>
  );
}

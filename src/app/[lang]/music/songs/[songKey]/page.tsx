import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, permanentRedirect } from 'next/navigation';
import { Suspense } from 'react';

import {
  CrossBranchCovers,
  type CrossBranchGroupView,
} from '@/components/CrossBranchCovers/CrossBranchCovers';
import { SongHubControls } from '@/components/SongHubControls/SongHubControls';
import {
  type LineageCardData,
  type LineageTalentRef,
  SongLineage,
  type SongLineageShortcut,
} from '@/components/SongLineage/SongLineage';
import { Icon } from '@/components/ui/Icon';
import { PageContainer } from '@/components/ui/PageContainer';
import { getMusicCatalog, getTalents } from '@/db/queries';
import { crossBranchOf } from '@/domain/cross-branch';
import {
  buildSongTagStoplist,
  filterMusicItems,
  type MusicFilter,
  type MusicVideo,
  songDisplayKindOf,
} from '@/domain/music';
import { parseSongHubSearchParams, type SongHubView, songHubHref } from '@/domain/music-url';
import { anniversaryBadges } from '@/domain/song-anniversary';
import { collectSongHub, type SongHub } from '@/domain/song-hub';
import { songKeyFromTag, tagFromSongKey } from '@/domain/song-key';
import { buildLineage, pioneerOf } from '@/domain/song-lineage';
import { STREAM_CATEGORIES } from '@/domain/tags';
import { BRANCH_LABELS } from '@/domain/types';
import { DEFAULT_LOCALE, isLocale, type Locale, localeAlternates } from '@/i18n/config';
import { getDictionary } from '@/i18n/get-dictionary';
import { localizedTalentName } from '@/i18n/talent-name';
import type { Dictionary } from '@/i18n/types';
import { canonicalTagForSongKey, KNOWN_SERIES } from '@/ingestion/tags';
import { SITE_NAME } from '@/site';
import { fillTemplate } from '@/utils/template';

interface PageProps {
  params: Promise<{ lang: string; songKey: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** Fallback dot color for a participant missing from the roster (music page rule). */
const UNKNOWN_TALENT_COLOR = '#a1a1aa';

/**
 * Resolve the hub for a raw `[songKey]` segment: decode → canonicalize → group.
 * Returns `null` for malformed keys, stoplisted tags, and keys no video
 * carries — the page maps all three to `notFound()`, and `generateMetadata`
 * to the default catalog title. The grouping runs over the same `use cache`
 * reads as the catalog, so calling this from both the page body and
 * `generateMetadata` adds no extra DB cost.
 */
async function resolveSongHub(rawSongKey: string): Promise<{
  key: string;
  /** The key as requested — differs from `key` when the URL used an alias spelling. */
  requestedKey: string;
  hub: SongHub;
  roster: Awaited<ReturnType<typeof getTalents>>;
  statsAsOf: string | null;
} | null> {
  const requestedKey = tagFromSongKey(rawSongKey);
  if (!requestedKey) return null;
  // Alias-aware resolution (#200): a key derived from a known alias spelling
  // (romanization `odorupu`, kana drift `フォニィ`, a lyric mis-title
  // `踊ってない夜を知らない`) resolves to the canonical song's hub, so URLs
  // shared before the DB-level fold keep working. `canonicalTagForSongKey`
  // matches in song-key space (hyphenated multi-word aliases included) and is
  // a no-op for anything outside the curated synonym seed.
  const key = songKeyFromTag(canonicalTagForSongKey(requestedKey));
  if (!key) return null;

  const [catalog, roster] = await Promise.all([getMusicCatalog(), getTalents()]);

  // The SAME stoplist as the catalog's song grouping (Strict Lead rule from
  // #154): `KNOWN_SERIES` names are composed HERE — the domain layer never
  // imports ingestion code.
  const stoplist = buildSongTagStoplist({
    categories: STREAM_CATEGORIES,
    roster,
    seriesTags: KNOWN_SERIES.map((series) => series.canonical),
  });

  const hub = collectSongHub(catalog.videos, stoplist, key);
  if (!hub) return null;
  return { key, requestedKey, hub, roster, statsAsOf: catalog.statsAsOf };
}

/** "1 cover" / "{n} covers" — the dictionary's own singular/plural pair. */
function coversText(dict: Dictionary, count: number, locale: Locale): string {
  const sh = dict.music.songHub;
  if (count === 1) return sh.coverCountOne;
  return fillTemplate(sh.coverCountOther, { count: new Intl.NumberFormat(locale).format(count) });
}

function talentsText(dict: Dictionary, count: number, locale: Locale): string {
  const sh = dict.music.songHub;
  if (count === 1) return sh.talentCountOne;
  return fillTemplate(sh.talentCountOther, { count: new Intl.NumberFormat(locale).format(count) });
}

// Deliberately NO `generateStaticParams` (same rationale as the talent pages):
// one path per song key per locale would scale the build with the catalog.
// Rendered on demand instead; the `use cache` catalog read makes that cheap.

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { lang, songKey } = await params;
  const locale = isLocale(lang) ? lang : DEFAULT_LOCALE;
  const dict = await getDictionary(locale);

  // Malformed/unknown keys fall back to the catalog's default title — the page
  // body is what returns the actual 404.
  const resolved = await resolveSongHub(songKey);
  if (!resolved) return { title: dict.meta.musicTitle };
  const { key, hub } = resolved;

  const description = fillTemplate(dict.meta.songHubDescription, {
    name: hub.displayName,
    covers: coversText(dict, hub.covers.length, locale),
    talents: talentsText(dict, hub.talentCount, locale),
  });

  // Bespoke share card (issue #178): the song title + its "N covers · M singers"
  // reach, rendered by `/api/og/song` (relative — `metadataBase` resolves it).
  const ogImage = songOgImagePath(hub.displayName, hub.covers.length, hub.talentCount, locale);
  const brandedTitle = `${hub.displayName} — ${SITE_NAME}`;

  // Bare song title — the layout template brands it (`フォニイ — HoloSphere`).
  return {
    title: hub.displayName,
    description,
    // Canonical uses the *canonical* key, so spelling/width variants of the
    // same song all point search engines at one URL.
    alternates: localeAlternates(locale, `/music/songs/${encodeURIComponent(key)}`),
    openGraph: {
      title: brandedTitle,
      description,
      type: 'website',
      siteName: SITE_NAME,
      locale: locale === 'ja' ? 'ja_JP' : 'en_US',
      url: `/${locale}/music/songs/${encodeURIComponent(key)}`,
      images: [{ url: ogImage, width: 1200, height: 630, alt: brandedTitle }],
    },
    twitter: {
      card: 'summary_large_image',
      title: brandedTitle,
      description,
      images: [ogImage],
    },
  };
}

/** Relative path to the song-hub OG image (`metadataBase` resolves it). */
function songOgImagePath(title: string, covers: number, talents: number, locale: Locale): string {
  const sp = new URLSearchParams({
    title,
    covers: String(covers),
    talents: String(talents),
    lang: locale,
  });
  return `/api/og/song?${sp.toString()}`;
}

/**
 * `/music/songs/[songKey]` — the song hub (epic #153, issue #156): one song's
 * cover lineage, told chronologically. The URL is the single source of truth
 * (`?sort= ?shorts= ?karaoke=`); data comes from the same two `use cache`
 * reads as the catalog, and everything else is pure `src/domain` derivation —
 * no per-request DB query, no YouTube API call, ever.
 *
 * Rendering: the dynamic params only exist at request time and there is no
 * `generateStaticParams`, so (Cache Components' blocking-route rule, like the
 * talent page) the whole request-bound body sits under `<Suspense>`.
 */
export default function SongHubPage({ params, searchParams }: PageProps) {
  return (
    <Suspense
      fallback={
        <PageContainer gap="md" aria-busy="true">
          <div className="h-5 w-40 animate-pulse rounded bg-white/10 motion-reduce:animate-none" />
          <div className="h-10 w-72 animate-pulse rounded bg-white/10 motion-reduce:animate-none" />
          <div className="h-8 w-96 max-w-full animate-pulse rounded-full bg-white/5 motion-reduce:animate-none" />
          <div className="flex flex-col gap-4">
            {['a', 'b', 'c'].map((id) => (
              <div
                key={id}
                className="h-32 animate-pulse rounded-2xl border border-white/10 bg-white/[0.03] motion-reduce:animate-none"
              />
            ))}
          </div>
        </PageContainer>
      }
    >
      <SongHubContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function SongHubContent({ params, searchParams }: PageProps) {
  const { lang, songKey } = await params;
  const locale = isLocale(lang) ? lang : DEFAULT_LOCALE;
  const dict = await getDictionary(locale);
  const sh = dict.music.songHub;

  const resolved = await resolveSongHub(songKey);
  if (!resolved) notFound();
  const { key, requestedKey, hub, roster, statsAsOf } = resolved;

  const view = parseSongHubSearchParams(await searchParams);

  // An alias URL is served at its canonical address instead (#200): one hub,
  // one public URL — search engines and shared links converge on the
  // canonical key. 308 keeps the view params via `songHubHref`.
  if (key !== requestedKey) {
    permanentRedirect(songHubHref(locale, key, view));
  }

  // ---- Visibility (Shorts/karaoke, catalog semantics) --------------------
  // The key's *existence* is filter-independent (an all-Shorts song is a valid
  // hub, never a 404); only the lineage list is filtered.
  const viewFilter: MusicFilter = {};
  if (view.shorts) viewFilter.shorts = view.shorts;
  if (view.karaoke) viewFilter.karaoke = true;

  // The view filter applies to the WHOLE group — covers AND the pinned
  // originals. An uploader-marked #shorts promo clip tagged `original` is
  // still a Short (#167): pinning it unconditionally would leak Shorts into
  // the default view, and toggle counts that ignored originals would read
  // "(+0)" while a toggle actually reveals videos.
  const group = [...hub.originals, ...hub.covers];
  const visibleOriginals = filterMusicItems(hub.originals, viewFilter, roster);
  const visibleCovers = filterMusicItems(hub.covers, viewFilter, roster);
  const hiddenCount = group.length - visibleOriginals.length - visibleCovers.length;

  const countVisible = (patch: Partial<MusicFilter>): number =>
    filterMusicItems(group, { ...viewFilter, ...patch }, roster).length;
  const toggleCounts = {
    shortsAdditional: Math.max(
      0,
      countVisible({ shorts: 'include' }) - countVisible({ shorts: 'exclude' }),
    ),
    shortsOnly: countVisible({ shorts: 'only' }),
    karaokeAdditional: Math.max(
      0,
      countVisible({ karaoke: true }) - countVisible({ karaoke: false }),
    ),
  };

  // ---- Lineage ------------------------------------------------------------
  // The pioneer is the chronologically first cover of the WHOLE song (computed
  // pre-filter), so a filtered or re-sorted view can never crown a different
  // "first" — at most the badge is absent while its video is hidden.
  const talentsById = new Map(roster.map((talent) => [talent.id, talent]));
  const talentRefsOf = (video: MusicVideo): LineageTalentRef[] => {
    const ids = [video.hostId, ...video.participantIds.filter((id) => id !== video.hostId)];
    return ids.map((id) => {
      const talent = talentsById.get(id);
      return {
        name: talent ? localizedTalentName(talent, locale) : id,
        color: talent?.color ?? UNKNOWN_TALENT_COLOR,
      };
    });
  };
  // Request-time "today" for the anniversary badges — derived in this
  // Suspense-bound body, never inside a `use cache` read.
  const now = new Date();
  const toCard = (
    video: MusicVideo,
    isPioneer: boolean,
    yearLabel: number | null,
  ): LineageCardData => ({
    id: video.id,
    title: video.title,
    // Badge kind: a 踊ってみた entry reads as dance (踊ってみた), not 歌ってみた (#187).
    kind: songDisplayKindOf(video),
    startedAt: video.startedAt,
    durationMin: video.durationMin,
    viewCount: video.viewCount,
    likeCount: video.likeCount,
    commentCount: video.commentCount,
    talents: talentRefsOf(video),
    isPioneer,
    yearLabel,
    badges: anniversaryBadges(video, now),
  });

  const pioneerId = pioneerOf(hub.covers)?.id ?? null;
  const entries = buildLineage(visibleCovers, view.sort).map((entry) =>
    toCard(entry.video, entry.video.id === pioneerId, entry.yearLabel),
  );
  // Pinned originals respect the same view filter: the full-length original
  // stays pinned by default, while #shorts promo clips of the song surface
  // only when the Shorts toggle reveals them.
  const pinned = visibleOriginals.map((video) => toCard(video, false, null));

  // ---- Cross-branch discovery (issue #176) --------------------------------
  // Grouped over the WHOLE song group (every version, view-filter-independent)
  // — the song's cross-branch reach is a stable fact, not a function of the
  // current Shorts/karaoke toggle. Empty (single-branch) → the section is absent.
  const crossBranchGroups: CrossBranchGroupView[] = crossBranchOf(
    [...hub.originals, ...hub.covers],
    roster,
  ).map((group) => ({
    branch: group.branch,
    branchLabel: BRANCH_LABELS[group.branch],
    versionCount: group.versionCount,
    talents: group.talents.map((entry) => {
      const talent = talentsById.get(entry.id);
      return {
        id: entry.id,
        name: talent ? localizedTalentName(talent, locale) : entry.id,
        color: entry.color,
      };
    }),
  }));

  // ---- Empty-view shortcuts (encouraging, never a dead end) ---------------
  // Offered only when they actually reveal covers; in the rare case where a
  // cover needs BOTH toggles (e.g. tagged shorts + singing_stream), each chip
  // enables both so one tap always works.
  const emptyShortcuts: SongLineageShortcut[] = [];
  if (visibleCovers.length === 0 && hiddenCount > 0) {
    const withShorts = countVisible({ shorts: 'include' });
    const withKaraoke = countVisible({ karaoke: true });
    const needBoth = withShorts === 0 && withKaraoke === 0;
    const bothView: Partial<SongHubView> = needBoth ? { shorts: 'include', karaoke: true } : {};
    if (withShorts > 0 || needBoth) {
      emptyShortcuts.push({
        label: sh.lineage.includeShorts,
        href: songHubHref(locale, key, { ...view, shorts: 'include', ...bothView }),
      });
    }
    if (withKaraoke > 0 || needBoth) {
      emptyShortcuts.push({
        label: sh.lineage.includeKaraoke,
        href: songHubHref(locale, key, { ...view, karaoke: true, ...bothView }),
      });
    }
  }

  const statsAsOfText = statsAsOf
    ? fillTemplate(dict.music.footer.dataAsOf, {
        date: new Intl.DateTimeFormat(locale, {
          year: 'numeric',
          month: 'short',
          day: 'numeric',
        }).format(new Date(statsAsOf)),
      })
    : null;

  return (
    <PageContainer gap="md">
      <nav aria-label="Breadcrumb">
        <Link
          href={`/${locale}/music`}
          data-testid="back-to-music"
          className="inline-flex items-center gap-1 text-sm text-white/60 transition hover:text-white motion-reduce:transition-none"
        >
          <Icon name="arrow-left" className="h-4 w-4" />
          {sh.backToMusic}
        </Link>
      </nav>

      <header className="space-y-1">
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl" data-testid="song-hub-title">
          {hub.displayName}
        </h1>
        <p className="text-sm text-white/60" data-testid="song-hub-summary">
          {coversText(dict, hub.covers.length, locale)}
          <span aria-hidden="true"> · </span>
          {talentsText(dict, hub.talentCount, locale)}
        </p>
      </header>

      <SongHubControls
        lang={locale}
        songKey={key}
        view={view}
        counts={toggleCounts}
        labels={sh.controls}
        locale={locale}
      />

      <SongLineage
        pinned={pinned}
        entries={entries}
        hiddenCount={hiddenCount}
        emptyShortcuts={emptyShortcuts}
        locale={locale}
        labels={sh.lineage}
        cardLabels={dict.music.card}
        anniversaryLabels={dict.music.anniversary}
      />

      <CrossBranchCovers groups={crossBranchGroups} labels={sh.crossBranch} />

      <footer className="flex flex-col gap-1 text-xs text-white/40">
        {statsAsOfText && <p data-testid="song-hub-as-of">{statsAsOfText}</p>}
        <p data-testid="song-hub-stats-since">{sh.footer.statsSince}</p>
        <p data-testid="song-hub-caveat">{sh.footer.caveat}</p>
      </footer>
    </PageContainer>
  );
}

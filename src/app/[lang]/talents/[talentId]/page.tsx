import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import { type ReactNode, Suspense } from 'react';

import { Backdrop } from '@/components/Backdrop/Backdrop';
import { RecentVideos } from '@/components/RecentVideos/RecentVideos';
import { ScrollToHash } from '@/components/ScrollToHash/ScrollToHash';
import { TalentCollabs } from '@/components/TalentCollabs/TalentCollabs';
import { TalentDirection } from '@/components/TalentDirection/TalentDirection';
import { TalentEmptyState } from '@/components/TalentEmptyState/TalentEmptyState';
import { TalentGames } from '@/components/TalentGames/TalentGames';
import { TalentHero } from '@/components/TalentHero/TalentHero';
import { TalentMoments } from '@/components/TalentMoments/TalentMoments';
import { TalentNearMilestones } from '@/components/TalentNearMilestones/TalentNearMilestones';
import { TalentSongs } from '@/components/TalentSongs/TalentSongs';
import {
  type TalentStat,
  TalentStatRow,
  TalentSummary,
} from '@/components/TalentSummary/TalentSummary';
import { TalentTheme } from '@/components/TalentTheme/TalentTheme';
import { TalentToc } from '@/components/TalentToc/TalentToc';
import { TalentViews } from '@/components/TalentViews/TalentViews';
import { PageContainer } from '@/components/ui/PageContainer';
import { ENDED_ACTIVITIES } from '@/data/ended-activities';
import { findPenlight } from '@/data/penlight-colors';
import { TALENT_PICTURES } from '@/data/talent-pictures';
import type { TalentMilestone } from '@/db/mappers';
import {
  getDevotionIndex,
  getLatestStreamDate,
  getTalentGrowth,
  getTalentMilestones,
  getTalentMomentVideos,
  getTalentMusic,
  getTalentPageData,
  getTalentRecentStreams,
  getTalentReplay,
  getTalentSongGains,
  getTalents,
  getTalentTopVideos,
} from '@/db/queries';
import { branchPath } from '@/domain/branch/branch-param';
import { VIEW_MILESTONES } from '@/domain/song/view-milestones';
import { buildTalentMoments, momentVideoIds } from '@/domain/talent/moments';
import {
  formatNextCelebration,
  japanToday,
  nextCelebration,
} from '@/domain/talent/next-celebration';
import {
  formatHours,
  formatWholeCount,
  type TalentSectionId,
  talentTocItems,
  viewGainStat,
} from '@/domain/talent/talent-frame';
import { talentTheme } from '@/domain/talent/talent-theme';
import { musicTalentPath, talentPath, talentsHref } from '@/domain/talent/talent-url';
import { talentViewHref } from '@/domain/talent/talent-view';
import { buildViewGains, type ViewGains } from '@/domain/talent/weekly-views';
import { isShorts } from '@/domain/video/music';
import { musicHrefAt } from '@/domain/video/video-url';
import { affiliationLabel, affiliationParts } from '@/i18n/affiliation-label';
import { DEFAULT_LOCALE, isLocale, type Locale } from '@/i18n/config';
import { getDictionary } from '@/i18n/get-dictionary';
import { localizedTalentName } from '@/i18n/talent-name';
import type { Dictionary } from '@/i18n/types';
import { JsonLd } from '@/seo/JsonLd';
import { buildBreadcrumbJsonLd, buildTalentJsonLd } from '@/seo/json-ld';
import { fullTitle, pageMetadata } from '@/seo/page-metadata';
import { getSiteUrl, SITE_NAME } from '@/site';
import { formatCount } from '@/utils/format';
import { fillTemplate } from '@/utils/template';

import { SAMPLE_TALENT_ID } from '../sample-params';

/** The same pictures as on `/talents`, by talent id. */
const PICTURES = new Map(
  TALENT_PICTURES.map(({ talentId, videoId, crop }) => [talentId, { videoId, crop }]),
);

/** People who graduated or ended their activities aren't listed as a unit's members. */
const ENDED_IDS = new Set(ENDED_ACTIVITIES.map((entry) => entry.talentId));

interface PageParams {
  params: Promise<{ lang: string; talentId: string }>;
  /** `?m=<kind>` selects which milestone's OG image the share card unfurls. */
  searchParams: Promise<{ m?: string }>;
}

/**
 * The milestone's formatted datum for the share card — only the most-viewed kind
 * carries a numeric value; `null` otherwise or when hidden.
 */
function milestoneValueText(m: TalentMilestone, locale: Locale, viewsLabel: string): string | null {
  if (m.kind !== 'most_viewed_stream' || m.value == null) return null;
  const count = new Intl.NumberFormat(locale, {
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(m.value);
  return `${count} ${viewsLabel}`;
}

/** Relative path to the dynamic OG image for one milestone (`metadataBase` resolves it). */
function milestoneOgPath(
  talentName: string,
  m: TalentMilestone,
  locale: Locale,
  viewsLabel: string,
): string {
  const sp = new URLSearchParams({ name: talentName, label: m.label, kind: m.kind });
  const value = milestoneValueText(m, locale, viewsLabel);
  if (value) sp.set('value', value);
  return `/api/og/milestone?${sp.toString()}`;
}

// Only ONE talent per locale is prerendered (see `sample-params.ts`), not every
// talent: prerendering an oshi page per talent per locale (~150 paths) made the
// build scale with both the roster and the dataset — each path re-derives its
// aggregates over every stream — and the accumulated prerender output is what
// overflowed V8's string limit on Vercel's single-worker build machine. Every
// other talent is rendered on its first request; the `use cache` reads make that
// cheap and the result is cached on the same `cacheLife` window as the dashboards.
export function generateStaticParams() {
  return [{ talentId: SAMPLE_TALENT_ID }];
}

export async function generateMetadata({ params, searchParams }: PageParams): Promise<Metadata> {
  const { lang, talentId } = await params;
  const { m: requestedKind } = await searchParams;
  const locale = isLocale(lang) ? lang : DEFAULT_LOCALE;
  const dict = await getDictionary(locale);
  // Reuse the same scoped, per-talent cache entry the page render uses, so
  // metadata adds no extra whole-table read (and resolves the localized name).
  const data = await getTalentPageData(talentId, locale);
  if (!data) return { title: dict.meta.talentNotFound };
  const { talent } = data.profile;

  // Pick the milestone to feature in the share card: the one `?m=<kind>` names (set
  // by a shared link), else the first (most-viewed comes first). The
  // milestones read is cached + talent-tagged, so this adds no extra DB cost.
  const milestones = await getTalentMilestones(talentId);
  const featured =
    (requestedKind && milestones.find((m) => m.kind === requestedKind)) || milestones[0] || null;
  const ogImage = featured
    ? milestoneOgPath(talent.name, featured, locale, dict.talentMoments.ogViews)
    : undefined;

  // Page <title> is the bare talent name; the layout template brands it
  // (`Pekora — HoloSphere`), and the cards use the same title.
  return pageMetadata({
    locale,
    path: `/talents/${talentId}`,
    title: talent.name,
    description: fillTemplate(dict.meta.talentDescription, {
      name: talent.name,
      affiliation: affiliationLabel(talent.generation, locale),
    }),
    image: ogImage ? { url: ogImage, alt: fullTitle(talent.name) } : undefined,
  });
}

/** Placeholder for a card whose data streams in behind `<Suspense>`; honors reduced motion. */
function CardSkeleton() {
  return (
    <div
      aria-busy="true"
      className="h-56 animate-pulse rounded-xl bg-white/[0.04] motion-reduce:animate-none"
    />
  );
}

/*
 * Streamed board contents. Each reads only its own scoped, cached, per-talent slice and
 * is mounted inside a `<Suspense>` so the page's header/stats/mix (which need only
 * `getTalentPageData`) paint immediately instead of waiting on the slowest read. Since
 * #190 the growth series is a single precomputed `talent_growth` row rather than a sort
 * over the unbounded `video_stats_history`, so the gap has narrowed — the boundaries stay
 * because the reads are still independent and streaming keeps a slow one from holding the
 * page. Shared reads (`getTalentGrowth`, `getDevotionIndex`) are `use cache`, so reading
 * them from two components resolves one query.
 */

/**
 * 盛り上がった動画 (#387): comment spikes, records and the highest like rate in one list.
 * Three cached per-talent rollups, then one small read of the videos they name (to class
 * each as MV・歌 or 配信 and date the records).
 */
async function MomentsContent({
  talentId,
  talentName,
  dict,
  locale,
}: {
  talentId: string;
  talentName: string;
  dict: Dictionary;
  locale: Locale;
}) {
  const [replay, milestones, devotion] = await Promise.all([
    getTalentReplay(talentId),
    getTalentMilestones(talentId),
    getDevotionIndex(talentId),
  ]);
  const sources = { chapters: replay.chapters, milestones, topVideo: devotion.topVideo };
  const videos = await getTalentMomentVideos(talentId, momentVideoIds(sources));
  const moments = buildTalentMoments({ ...sources, videos }, dict.talentMoments, locale);
  return (
    <TalentMoments
      moments={moments}
      labels={dict.talentMoments}
      locale={locale}
      talentName={talentName}
    />
  );
}

/** How many of their top videos the 再生数 section lists: 5, and 5 more behind 「10位まで見る」. */
const TOP_VIDEOS = 10;

/**
 * The 再生数 section (#386). The weekly gains come from the growth rollup the page
 * already read for the summary, so the summary and the headline are one number;
 * only the list of their most-viewed videos streams in.
 */
async function ViewsContent({
  talentId,
  gains,
  videoCount,
  debut,
  statLabel,
  dict,
  locale,
}: {
  talentId: string;
  gains: ViewGains | null;
  videoCount: number;
  debut: string;
  statLabel: string;
  dict: Dictionary;
  locale: Locale;
}) {
  const topVideos = await getTalentTopVideos(talentId, TOP_VIDEOS);
  return (
    <TalentViews
      gains={gains}
      videoCount={videoCount}
      topVideos={topVideos}
      debut={debut}
      statLabel={statLabel}
      locale={locale}
      labels={dict.talent.views}
    />
  );
}

/**
 * An unknown id is checked against the cached roster before anything streams, so
 * it gets a real 404 status (#284): once the response streams, the status is
 * fixed at 200. The page itself streams in under `<Suspense>`, because it waits
 * for the request (`connection()`, for "today"). The fallback is a minimal
 * skeleton in the page's frame.
 */
export default async function TalentAnalyticsPage({ params }: PageParams) {
  const { talentId } = await params;
  const roster = await getTalents();
  if (!roster.some((entry) => entry.id === talentId)) notFound();
  return (
    <Suspense
      fallback={
        <PageContainer gap="md" aria-busy="true">
          <div className="h-5 w-40 animate-pulse rounded bg-white/10" />
          <div className="h-10 w-72 animate-pulse rounded bg-white/10" />
          <div className="h-64 animate-pulse rounded-2xl bg-white/[0.04]" />
        </PageContainer>
      }
    >
      <TalentAnalytics params={params} />
    </Suspense>
  );
}

/**
 * One section of the main column, with the id the table of contents links to and
 * named by its heading (`labelledBy`, the heading's id). The sticky table of
 * contents is kept clear by the page's `scroll-padding-top` (set in `globals.css`
 * while the table of contents is on the page), which also covers focus moving
 * behind it.
 */
function PageSection({
  id,
  labelledBy,
  children,
}: {
  id: TalentSectionId;
  labelledBy: string;
  children: ReactNode;
}) {
  return (
    <section
      id={id}
      aria-labelledby={labelledBy}
      data-testid={`talent-section-${id}`}
      className="flex flex-col gap-8"
    >
      {children}
    </section>
  );
}

async function TalentAnalytics({ params }: { params: PageParams['params'] }) {
  const { lang, talentId } = await params;
  const locale = isLocale(lang) ? lang : DEFAULT_LOCALE;
  const dict = await getDictionary(locale);
  const t = dict.talent;
  const f = t.frame;

  // The page checked the id on this cached roster before streaming (#284).
  const roster = await getTalents();
  if (!roster.some((entry) => entry.id === talentId)) notFound();

  // The top of the page waits for these scoped `use cache` reads, started together:
  // the derived profile (with the yearly trends), their songs and pictures, their
  // recent videos (a picture for someone without music), the growth rollup (one
  // small row, for the summary's numbers), how far the import has reached and each
  // song's last 7 days (#432; empty until the nightly rollup first runs: 「—」, no estimates).
  // Streaming the pictures or the numbers in later would move the page. Every other
  // board streams below. Components only get pre-aggregated props, never raw rows.
  const [data, music, recent, growth, importedThrough, songGains] = await Promise.all([
    getTalentPageData(talentId, locale),
    getTalentMusic(talentId),
    getTalentRecentStreams(talentId),
    getTalentGrowth(talentId),
    getLatestStreamDate(),
    getTalentSongGains(talentId),
  ]);
  if (!data) notFound();
  const { profile, direction } = data;
  const talent = profile.talent;

  const art =
    music.art.length > 0
      ? music.art
      : recent.slice(0, 1).map((video) => ({ videoId: video.id, vertical: isShorts(video) }));
  const hasSongLists = music.top.length > 0 || music.originals.length > 0;
  const songsNote = fillTemplate(t.songsNote, {
    list: VIEW_MILESTONES.map((value) => formatCount(value, locale)).join(
      dict.music.talent.footer.milestoneJoin,
    ),
  });
  const songLabels = {
    growth: t.songGrowth,
    count: t.views.count,
    statHidden: dict.music.card.statHidden,
  };
  // A date without a time: read it as UTC, so it never moves by a day.
  const debutDate = new Intl.DateTimeFormat(locale, {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(talent.debutDate));

  const penlight = findPenlight(talentId);

  // "Today" is different on every request, so it waits for one. Counted in Japan
  // time (#309).
  await connection();
  // Nothing to look forward to for someone who graduated or ended their activities.
  const today = japanToday(new Date());
  const next = ENDED_IDS.has(talentId) ? null : nextCelebration(talent, today);

  // Times, written as the date in Japan, like the home page's.
  const dateOf = (iso: string) =>
    new Intl.DateTimeFormat(locale, {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      timeZone: 'Asia/Tokyo',
    }).format(new Date(iso));
  const importedDate = importedThrough ? dateOf(importedThrough) : null;
  // When their videos were last measured, changed or not (#393). Rows written before
  // #393 only have the latest change.
  const measuredAt = growth.measuredAt ?? growth.latestCapturedAt;
  const note = [
    importedDate ? fillTemplate(f.importedVideos, { date: importedDate }) : null,
    measuredAt ? fillTemplate(f.updatedViews, { date: dateOf(measuredAt) }) : null,
  ].filter((line) => line !== null);

  const picture = PICTURES.get(talentId);
  const generation = affiliationLabel(talent.generation, locale);
  const affiliation = affiliationParts(talent.generation, locale);

  const hero = {
    name: talent.name,
    branch: {
      label: affiliation.branch,
      href: branchPath(locale, profile.branch),
    },
    unit: affiliation.unit,
    debut: fillTemplate(t.debuted, { date: debutDate }),
    penlight: penlight
      ? fillTemplate(t.penlight.line, {
          color: t.penlight.colors[penlight.color],
          fes: penlight.fes,
        })
      : null,
    celebration: next ? formatNextCelebration(next, f.celebration, locale) : null,
    // "Back" returns to the Talents directory, the parent of every talent (epic #222).
    back: { label: t.backToTalents, href: talentsHref(locale) },
    songs: music.songsFilter
      ? {
          label: t.songsLink,
          href: musicHrefAt(musicTalentPath(locale, talentId), music.songsFilter),
        }
      : null,
    channel: talent.youtubeChannelId
      ? {
          label: f.channel,
          shortLabel: f.channelShort,
          href: `https://www.youtube.com/channel/${encodeURIComponent(talent.youtubeChannelId)}`,
          newTab: f.newTab,
        }
      : null,
    art,
  };

  // The person, their branch and channel as the header shows them, and where the
  // page sits. Search and AI engines read these (#440, #441).
  const siteUrl = getSiteUrl();
  const path = talentPath(locale, talentId);
  const structuredData = (
    <>
      <JsonLd
        data={buildTalentJsonLd({
          siteUrl,
          path,
          name: talent.name,
          // Someone who graduated is no longer a member of the branch.
          branch: ENDED_IDS.has(talentId) ? null : `hololive ${affiliation.branch}`,
          channelUrl: hero.channel?.href ?? null,
        })}
      />
      <JsonLd
        data={buildBreadcrumbJsonLd(siteUrl, [
          { name: SITE_NAME, path: `/${locale}` },
          { name: dict.meta.talentsTitle, path: talentsHref(locale) },
          { name: talent.name, path },
        ])}
      />
    </>
  );

  // Nothing of theirs counted yet — no videos of their own, no appearances in others'
  // and no songs: what is going on and who they debuted with, instead of a page of
  // zeros (D-empty-sp). Someone who has only appeared in others' streams gets the
  // normal page, with their numbers and collaborators.
  if (profile.hostedStreamCount === 0 && profile.guestAppearanceCount === 0 && !hasSongLists) {
    const mates = roster
      .filter(
        (other) =>
          other.generation === talent.generation &&
          other.id !== talentId &&
          !ENDED_IDS.has(other.id),
      )
      .map((other) => ({
        id: other.id,
        name: localizedTalentName(other, locale),
        color: other.color,
        href: talentPath(locale, other.id),
        picture: PICTURES.get(other.id),
      }));
    return (
      <TalentTheme theme={talentTheme(talent.color)}>
        <PageContainer gap="md">
          {structuredData}
          {art[0] ? <Backdrop art={[art[0]]} tone="faint" /> : null}
          <TalentHero {...hero} portrait={picture ?? null} />
          <TalentEmptyState
            heading={f.empty.heading}
            body={
              importedDate
                ? fillTemplate(f.empty.body, { date: importedDate, name: talent.name })
                : fillTemplate(f.empty.bodyNoDate, { name: talent.name })
            }
            matesHeading={fillTemplate(f.empty.mates, { group: generation })}
            mates={mates}
          />
        </PageContainer>
      </TalentTheme>
    );
  }

  // One source for the summary's number and the views section's headline (#386).
  const viewGains = buildViewGains(growth.points);
  const views = viewGainStat(viewGains, locale);
  const stats: TalentStat[] = [
    {
      label: fillTemplate(f.stats.viewsGained, { days: views.days }),
      value: views.value,
      unit: viewGains === null ? '' : `${views.unit}${f.stats.unitViews}`,
    },
    {
      label: f.stats.hosted,
      value: formatWholeCount(profile.hostedStreamCount, locale),
      unit: f.stats.unitStreams,
    },
    {
      label: f.stats.appearances,
      value: formatWholeCount(profile.guestAppearanceCount, locale),
      unit: f.stats.unitAppearances,
    },
    {
      label: f.stats.airtime,
      value: formatHours(profile.hostedMinutes, locale),
      unit: f.stats.unitHours,
    },
  ];
  const phoneStats: TalentStat[] = [
    {
      label: fillTemplate(f.stats.viewsGainedShort, { days: views.days }),
      value: views.value,
      unit: views.unit,
    },
    { ...stats[1], label: f.stats.hostedShort },
    { ...stats[2], label: f.stats.appearancesShort },
  ];

  const toc = talentTocItems(
    {
      songs: hasSongLists,
      // The views section has its own empty state until the rollup has points.
      views: profile.hostedStreamCount > 0,
      moments: profile.hostedStreamCount > 0,
      recent: recent.length > 0,
      direction: direction !== null,
      games: profile.topGames.length > 0,
      collab: profile.collaborators.length > 0,
    },
    f.toc,
  );
  const shows = new Set(toc.map((item) => item.id));

  return (
    <TalentTheme theme={talentTheme(talent.color)}>
      <PageContainer gap="md">
        {structuredData}
        {art[0] ? <Backdrop art={[art[0]]} tone="faint" /> : null}

        <TalentHero {...hero} stats={<TalentStatRow stats={phoneStats} label={t.statsAria} />} />

        <TalentToc items={toc} label={f.toc.aria} />
        {/* A shared `…#moments` link: the sections stream in after the browser has
          looked for the id, so this scrolls there once they have (#398). */}
        <ScrollToHash ids={toc.map((item) => item.id)} />

        <div className="mt-3 flex flex-col gap-16 lg:mt-4 lg:flex-row lg:items-start">
          <div className="hidden w-[240px] shrink-0 lg:block">
            <TalentSummary
              name={talent.name}
              color={talent.color}
              picture={picture}
              stats={stats}
              statsLabel={t.statsAria}
              collaborators={profile.collaborators.slice(0, 5).map((c) => ({
                id: c.talentId,
                name: c.name,
                color: c.color,
                href: talentPath(locale, c.talentId),
                picture: PICTURES.get(c.talentId),
                count: fillTemplate(f.collaboratorCount, {
                  count: formatWholeCount(c.sessions, locale),
                }),
              }))}
              collaboratorsHeading={f.collaboratorsTop}
              note={note}
              label={f.summaryAria}
            />
          </div>

          <div className="flex min-w-0 flex-1 flex-col gap-16 lg:gap-20">
            {shows.has('songs') ? (
              // Both lists are headed; the first one shown names the section.
              <PageSection
                id="songs"
                labelledBy={music.top.length > 0 ? 'top-songs' : 'recent-originals'}
              >
                <div className="flex flex-col gap-12">
                  <TalentSongs
                    id="top-songs"
                    heading={t.topSongs}
                    videos={music.top}
                    columns="three"
                    gains={songGains}
                    locale={locale}
                    labels={songLabels}
                  />
                  <TalentSongs
                    id="recent-originals"
                    heading={t.recentOriginals}
                    videos={music.originals}
                    columns="four"
                    gains={songGains}
                    locale={locale}
                    labels={songLabels}
                  />
                  <TalentNearMilestones
                    videos={music.near}
                    gains={songGains}
                    locale={locale}
                    labels={songLabels}
                  />
                </div>
                <p className="-mt-4 text-[13px] text-muted" data-testid="talent-songs-note">
                  {songsNote}
                </p>
              </PageSection>
            ) : null}

            {/* 再生数 (#386): views gained lately, week by week, and the most-viewed
              videos. Shown when they have their own videos, with a one-line empty
              state until the growth rollup has points. */}
            {shows.has('views') ? (
              <PageSection id="views" labelledBy="views-heading">
                <Suspense fallback={<CardSkeleton />}>
                  <ViewsContent
                    talentId={talentId}
                    gains={viewGains}
                    videoCount={growth.videoCount}
                    debut={hero.debut}
                    statLabel={stats[0].label}
                    dict={dict}
                    locale={locale}
                  />
                </Suspense>
              </PageSection>
            ) : null}

            {/* 盛り上がった動画 (#387): comment spikes and records in one list, streamed. */}
            {shows.has('moments') ? (
              <PageSection id="moments" labelledBy="moments-heading">
                <Suspense fallback={<CardSkeleton />}>
                  <MomentsContent
                    talentId={talentId}
                    talentName={talent.name}
                    dict={dict}
                    locale={locale}
                  />
                </Suspense>
              </PageSection>
            ) : null}

            {/* Recent videos, games and collaborators (#388): no boxes, like the songs. */}
            {shows.has('recent') ? (
              <PageSection id="recent" labelledBy="recent-heading">
                <RecentVideos
                  videos={recent}
                  headingId="recent-heading"
                  labels={t.recentVideos}
                  categoryLabels={dict.categoryTrends.chart.categories}
                  locale={locale}
                  today={today}
                />
              </PageSection>
            ) : null}

            {shows.has('direction') ? (
              <PageSection id="direction" labelledBy="talent-direction">
                <TalentDirection
                  direction={direction}
                  locale={locale}
                  labels={t.direction}
                  activityHref={talentViewHref(locale, 'activity')}
                />
              </PageSection>
            ) : null}

            {shows.has('games') ? (
              <PageSection id="games" labelledBy="games-heading">
                <TalentGames
                  games={profile.topGames}
                  headingId="games-heading"
                  labels={t.games}
                  locale={locale}
                />
              </PageSection>
            ) : null}

            {shows.has('collab') ? (
              <PageSection id="collab" labelledBy="collab-heading">
                <TalentCollabs
                  talentId={talentId}
                  collabs={profile.collaborators.map((c) => ({
                    id: c.talentId,
                    name: c.name,
                    generation: c.generation && affiliationLabel(c.generation, locale),
                    color: c.color,
                    sessions: c.sessions,
                    picture: PICTURES.get(c.talentId),
                  }))}
                  headingId="collab-heading"
                  labels={t.collabs}
                  locale={locale}
                />
              </PageSection>
            ) : null}

            {/* On a phone, how fresh the data is closes the page; on a PC it is in the
              summary. */}
            {note.length > 0 ? (
              <p
                data-testid="talent-data-note-phone"
                className="text-muted text-xs leading-[1.8] lg:hidden"
              >
                {note.join(f.noteJoin)}
              </p>
            ) : null}
          </div>
        </div>
      </PageContainer>
    </TalentTheme>
  );
}

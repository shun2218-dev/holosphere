import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import { cache, type ReactNode } from 'react';

import { Backdrop } from '@/components/Backdrop/Backdrop';
import { PageSuspense } from '@/components/PageLoading/PageSuspense';
import { RecentVideos } from '@/components/RecentVideos/RecentVideos';
import { ScrollToHash } from '@/components/ScrollToHash/ScrollToHash';
import { TalentCollabs } from '@/components/TalentCollabs/TalentCollabs';
import { TalentDirection } from '@/components/TalentDirection/TalentDirection';
import { TalentEmptyState } from '@/components/TalentEmptyState/TalentEmptyState';
import { TalentGames } from '@/components/TalentGames/TalentGames';
import { CelebrationLocalTime } from '@/components/TalentHero/CelebrationLocalTime';
import { TalentHero } from '@/components/TalentHero/TalentHero';
import { TalentKaraoke } from '@/components/TalentKaraoke/TalentKaraoke';
import { type TalentLiveItem, TalentLives } from '@/components/TalentLives/TalentLives';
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
import { TalentUnitMates } from '@/components/TalentUnitMates/TalentUnitMates';
import { TalentViews } from '@/components/TalentViews/TalentViews';
import { PageContainer } from '@/components/ui/PageContainer';
import { ENDED_ACTIVITIES } from '@/data/ended-activities';
import { LIVE_SETLISTS } from '@/data/live-setlists';
import { LIVES } from '@/data/lives';
import { findPenlight } from '@/data/penlight-colors';
import { channelIdOf, isSharedChannelOwner } from '@/data/shared-channel';
import { groupsOf, isInGroup } from '@/data/talent-groups';
import { TALENT_PICTURES } from '@/data/talent-pictures';
import { X_ACCOUNTS, type XAccounts, xUrl } from '@/data/x-accounts';
import type { TalentMilestone } from '@/db/mappers';
import {
  getDevotionIndex,
  getLatestStreamDate,
  getTalentGrowth,
  getTalentKaraokeVideos,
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
import { hasSongsOf } from '@/domain/live/live';
import { shortLiveDates } from '@/domain/live/live-date';
import { livePath, livesPath } from '@/domain/live/live-url';
import { buildTalentLives, isOnToday, type TalentLive } from '@/domain/live/talent-lives';
import { nextViewMilestone } from '@/domain/song/view-milestones';
import { buildTalentSummary } from '@/domain/summary/talent-summary';
import { buildTalentMoments, momentVideoIds } from '@/domain/talent/moments';
import {
  formatNextCelebration,
  japanToday,
  nextCelebration,
} from '@/domain/talent/next-celebration';
import {
  formatHours,
  formatWholeCount,
  isNewcomer,
  songsEntry,
  type TalentSectionId,
  talentTocItems,
  viewGainStat,
  withOutsideKaraoke,
} from '@/domain/talent/talent-frame';
import { talentMusicHref } from '@/domain/talent/talent-music';
import { talentTheme } from '@/domain/talent/talent-theme';
import { musicTalentPath, talentPath, talentsHref } from '@/domain/talent/talent-url';
import { talentViewHref } from '@/domain/talent/talent-view';
import {
  buildViewGains,
  firstReadingDay,
  readingInstant,
  type ViewGains,
} from '@/domain/talent/weekly-views';
import { isShorts } from '@/domain/video/music';
import {
  affiliationLabel,
  affiliationParts,
  talentAffiliationLabel,
} from '@/i18n/affiliation-label';
import { DEFAULT_LOCALE, isLocale, type Locale } from '@/i18n/config';
import { getDictionary } from '@/i18n/get-dictionary';
import { localizedTalentName, sharedChannelNote } from '@/i18n/talent-name';
import type { Dictionary } from '@/i18n/types';
import { JsonLd } from '@/seo/JsonLd';
import { buildBreadcrumbJsonLd, buildTalentJsonLd } from '@/seo/json-ld';
import { fullTitle, pageMetadata } from '@/seo/page-metadata';
import { getSiteUrl, SITE_NAME } from '@/site';
import { formatCount } from '@/utils/format';
import { fillTemplate } from '@/utils/template';
import NotFound from '../../not-found';
import { SAMPLE_TALENT_ID } from '../sample-params';

/** The same pictures as on `/talents`, by talent id. */
const PICTURES = new Map(
  TALENT_PICTURES.map(({ talentId, videoId, crop }) => [talentId, { videoId, crop }]),
);

/** How many past lives the ライブ section lists (#505). `/lives` has the rest. */
const PAST_LIVES = 5;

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
  // No space between a Japanese number and its unit.
  return `${formatCount(m.value, locale)}${locale === 'ja' ? '' : ' '}${viewsLabel}`;
}

/** Relative path to the dynamic OG image for one milestone (`metadataBase` resolves it). */
function milestoneOgPath(
  talentName: string,
  m: TalentMilestone,
  locale: Locale,
  viewsLabel: string,
): string {
  const sp = new URLSearchParams({ name: talentName, label: m.label, kind: m.kind, lang: locale });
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

/** Whether the page exists. One answer per request, so the metadata and the page agree. */
const isOnRoster = cache(
  async (talentId: string): Promise<boolean> =>
    (await getTalents()).some((entry) => entry.id === talentId),
);

export async function generateMetadata({ params, searchParams }: PageParams): Promise<Metadata> {
  const { lang, talentId } = await params;
  const locale = isLocale(lang) ? lang : DEFAULT_LOCALE;
  const dict = await getDictionary(locale);
  // From here, not the page: see `missing/page.tsx`. The same check as the page's: the
  // two reads are cached apart, and only one of them may know a talent just added.
  if (!(await isOnRoster(talentId))) notFound();
  // Reuse the same scoped, per-talent cache entry the page render uses, so
  // metadata adds no extra whole-table read (and resolves the localized name).
  const data = await getTalentPageData(talentId, locale);
  if (!data) notFound();
  const { talent } = data.profile;

  // Pick the milestone to feature in the share card: the one `?m=<kind>` names (set
  // by a shared link), else the first (most-viewed comes first). The
  // milestones read is cached + talent-tagged, so this adds no extra DB cost.
  const { m: requestedKind } = await searchParams;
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
      affiliation: talentAffiliationLabel(talent, locale),
    }),
    image: ogImage ? { url: ogImage, alt: fullTitle(talent.name) } : undefined,
  });
}

/*
 * Board contents. Each reads only its own scoped, cached, per-talent slice, in a component
 * of its own so the reads run side by side. They aren't streamed one by one: the page has
 * one wait and appears whole (#618). On production they were ready within 0.03s of the
 * rest. Shared reads (`getTalentGrowth`, `getDevotionIndex`) are `use cache`, so reading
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
 * only the list of their most-viewed videos is read here.
 */
async function ViewsContent({
  talentId,
  gains,
  videoCount,
  pendingReason,
  dict,
  locale,
}: {
  talentId: string;
  gains: ViewGains | null;
  videoCount: number;
  pendingReason: string;
  dict: Dictionary;
  locale: Locale;
}) {
  const topVideos = await getTalentTopVideos(talentId, TOP_VIDEOS);
  return (
    <TalentViews
      gains={gains}
      videoCount={videoCount}
      topVideos={topVideos}
      pendingReason={pendingReason}
      locale={locale}
      labels={dict.talent.views}
    />
  );
}

/**
 * An unknown id is checked against the cached roster before anything streams, so
 * it gets a real 404 status (#284): once the response streams, the status is
 * fixed at 200. The page itself is under `PageSuspense`, because it waits for the
 * request (`connection()`, for "today").
 */
export default async function TalentAnalyticsPage({ params }: PageParams) {
  const { talentId } = await params;
  if (!(await isOnRoster(talentId))) return <NotFound />;
  return (
    <PageSuspense as="main">
      <TalentAnalytics params={params} />
    </PageSuspense>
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
  // small row, for the summary's numbers), how far the import has reached, their
  // karaoke streams (outside the music slice: someone who only sings there, #427) and
  // each song's last 7 days (#432; empty until the nightly rollup first runs: 「—」, no
  // estimates). Streaming the pictures or the numbers in later would move the page.
  // Every other board streams below. Components only get pre-aggregated props, never
  // raw rows.
  const [data, music, recent, growth, importedThrough, karaokeStreams, songGains] =
    await Promise.all([
      getTalentPageData(talentId, locale),
      getTalentMusic(talentId),
      getTalentRecentStreams(talentId),
      getTalentGrowth(talentId),
      getLatestStreamDate(),
      getTalentKaraokeVideos(talentId),
      getTalentSongGains(talentId),
    ]);
  if (!data) notFound();
  const { profile, direction } = data;
  const talent = profile.talent;

  const art =
    music.art.length > 0
      ? music.art
      : recent.slice(0, 1).map((video) => ({ videoId: video.id, vertical: isShorts(video) }));
  // What they sing, counted with their music page's own tabs, karaoke streams
  // outside the music slice included (#427).
  const singing = withOutsideKaraoke(music, karaokeStreams);
  const karaoke = singing.karaoke;
  // The hero's way into their songs, worded by what there is.
  const entry = songsEntry(singing.singing);
  // The 歌 section: their songs, or without any, the karaoke streams they sing in (#427).
  const hasSongs = entry?.kind === 'songs';
  const showsKaraoke = entry?.kind === 'karaoke';
  // Without videos on their own channel, a list with nothing in it is left out: 「まだありません」
  // could be untrue, because their channel may not be counted yet (#529).
  const hasOwnVideos = profile.hostedStreamCount > 0;
  const showsTop = hasOwnVideos || music.top.length > 0;
  const showsOriginals = hasOwnVideos || music.originals.length > 0;
  // A card above already heads for its milestone: 「もうすぐ大台」 leaves those out.
  const cardNearMilestone = [...music.top, ...music.originals].some(
    (video) => nextViewMilestone(video.viewCount)?.near,
  );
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
  // The group whose members are listed for a new talent: the one in the database.
  const generation = affiliationLabel(talent.generation, locale);
  const affiliation = affiliationParts(talent.generation, locale);

  const channelId = channelIdOf(talent);
  // Someone in the database but not in the list yet has none.
  const x: XAccounts | undefined = Object.hasOwn(X_ACCOUNTS, talentId)
    ? X_ACCOUNTS[talentId]
    : undefined;
  const channelNote = isSharedChannelOwner(talentId)
    ? sharedChannelNote(f.sharedChannel, roster, locale)
    : null;
  // Why the other one on their channel isn't among the partners (#541).
  const introNote = isSharedChannelOwner(talentId)
    ? sharedChannelNote(f.notCollab, roster, locale, talentId)
    : null;

  const hero = {
    name: talent.name,
    // Who they are (#445): the branch and the unit stay links (the unit's to the rest
    // of it, #427); the kinds are the 配信の傾向 chart's last year, and the partner the
    // first of よく一緒に配信する相手, both shown further down.
    intro: buildTalentSummary(
      {
        name: talent.name,
        branch: {
          label: `hololive ${affiliation.branch}`,
          href: branchPath(locale, profile.branch),
        },
        units: groupsOf(talent).map((group) => ({
          label: affiliationParts(group, locale).unit,
          href: talentsHref(locale, { group }),
        })),
        debut: debutDate,
        debutYear: new Date(talent.debutDate).getUTCFullYear(),
        direction,
        partner: profile.collaborators[0]
          ? { name: profile.collaborators[0].name, sessions: profile.collaborators[0].sessions }
          : null,
        // In the past for someone who graduated or ended their activities.
        ended: ENDED_IDS.has(talentId),
      },
      dict.summary.talent,
      locale,
    ),
    introNote,
    penlight: penlight
      ? fillTemplate(t.penlight.line, {
          color: t.penlight.colors[penlight.color],
          fes: penlight.fes,
        })
      : null,
    celebration: next ? formatNextCelebration(next, f.celebration, locale) : null,
    celebrationLocal: next ? (
      <CelebrationLocalTime date={next.date} template={f.celebration.local} locale={locale} />
    ) : null,
    // "Back" returns to the Talents directory, the parent of every talent (epic #222).
    back: { label: t.backToTalents, href: talentsHref(locale), navLabel: dict.nav.breadcrumb },
    songs:
      entry === null
        ? null
        : entry.kind === 'karaoke'
          ? {
              label: fillTemplate(t.karaokeLink, { count: formatWholeCount(entry.count, locale) }),
              href: '#songs',
            }
          : {
              label: entry.kind === 'shorts' ? t.songsLinkShorts : t.songsLink,
              href: talentMusicHref(
                musicTalentPath(locale, talentId),
                entry.kind === 'shorts' ? { tab: 'shorts' } : {},
              ),
            },
    channel: channelId
      ? {
          label: f.channel,
          shortLabel: f.channelShort,
          href: `https://www.youtube.com/channel/${encodeURIComponent(channelId)}`,
          newTab: f.newTab,
        }
      : null,
    x: x
      ? {
          accounts: [
            { handle: x.main, href: xUrl(x.main) },
            ...(x.sub ? [{ handle: x.sub, href: xUrl(x.sub), note: f.xSub }] : []),
          ],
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
          // `sameAs` names one person, so not the accounts that two people share.
          profileUrls: isSharedChannelOwner(talentId)
            ? []
            : [
                ...(hero.channel ? [hero.channel.href] : []),
                ...(hero.x?.accounts.map(({ href }) => href) ?? []),
              ],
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
  if (profile.hostedStreamCount === 0 && profile.guestAppearanceCount === 0 && entry === null) {
    const mates = roster
      .filter(
        (other) =>
          isInGroup(other, talent.generation) && other.id !== talentId && !ENDED_IDS.has(other.id),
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
  // Until there are readings on two days, 「集計中」 and why (#427): since when their
  // views have been recorded. A talent is read only from the day the site starts
  // tracking them, so a new one has no gain for their first day here.
  // The chart's only day, dated in Japan time like 「再生数は…に更新」.
  const firstReading = viewGains === null ? firstReadingDay(growth.points) : null;
  const firstReadingDate = firstReading
    ? dateOf(readingInstant(firstReading, growth.latestCapturedAt))
    : null;
  // Only their own videos are measured: someone with none has nothing to wait for.
  const collecting = viewGains === null && profile.hostedStreamCount > 0;
  const statsNote = !collecting
    ? null
    : firstReadingDate
      ? fillTemplate(f.viewsPending, { date: firstReadingDate })
      : f.viewsPendingNone;
  const pendingReason = firstReadingDate
    ? fillTemplate(t.views.pendingBody, { date: firstReadingDate, debut: debutDate })
    : fillTemplate(t.views.pendingBodyNone, { debut: debutDate });
  const viewsValue = collecting ? f.stats.collecting : views.value;
  const stats: TalentStat[] = [
    {
      label: fillTemplate(f.stats.viewsGained, { days: views.days }),
      value: viewsValue,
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
      note: f.stats.airtimeNote,
    },
  ];
  const phoneStats: TalentStat[] = [
    {
      label: fillTemplate(f.stats.viewsGainedShort, { days: views.days }),
      value: viewsValue,
      unit: views.unit,
    },
    { ...stats[1], label: f.stats.hostedShort },
    { ...stats[2], label: f.stats.appearancesShort },
  ];

  // From a list kept by hand, so nothing is read. Counted from the request's day, like
  // `/lives`: a cached "today" would leave a past live under 「開催予定」 (#505).
  const lives = buildTalentLives(LIVES, talentId, today);
  const toLiveItem = (listed: TalentLive): TalentLiveItem => {
    const { live, isGuest, days, cities } = listed;
    return {
      slug: live.slug,
      href: livePath(locale, live.slug, {
        talentId: hasSongsOf(live, LIVE_SETLISTS[live.slug], talentId) ? talentId : null,
      }),
      title: live.title,
      date: shortLiveDates(days).join(t.lives.join),
      startDate: days[0].startDate,
      mark: isOnToday(listed, today) ? dict.lives.today : null,
      place:
        cities?.map((city) => city[locale]).join(t.lives.join) ??
        live.venue?.[locale] ??
        dict.lives.venueUnknown,
      isGuest,
    };
  };

  // Someone with their own videos has every section, and an empty one says so (#529).
  // Only the lives are left out when there are none (UI_SPEC §1.6).
  const toc = talentTocItems(
    {
      songs: hasOwnVideos || showsKaraoke || (hasSongs && (showsTop || showsOriginals)),
      lives: lives.upcoming.length + lives.past.length > 0,
      views: hasOwnVideos,
      moments: hasOwnVideos,
      recent: recent.length > 0,
      direction: hasOwnVideos || direction !== null,
      games: hasOwnVideos || profile.topGames.length > 0,
      collab: hasOwnVideos || profile.collaborators.length > 0,
    },
    f.toc,
  );
  const shows = new Set(toc.map((item) => item.id));

  // Someone who debuted within the year: the others in their unit or generation, and
  // the way to all of them on `/talents` (#427). Roster order; nobody who has left.
  const unitMembers = isNewcomer(talent.debutDate, today)
    ? roster.filter((other) => isInGroup(other, talent.generation) && !ENDED_IDS.has(other.id))
    : [];
  // A date without a time: read it as UTC, so it never moves by a day.
  const debutDay = (date: string, withYear: boolean) =>
    new Intl.DateTimeFormat(locale, {
      ...(withYear ? { year: 'numeric' } : {}),
      month: withYear ? 'long' : 'short',
      day: 'numeric',
      timeZone: 'UTC',
    }).format(new Date(date));
  const unitMates = unitMembers
    .filter((other) => other.id !== talentId)
    .map((other) => ({
      id: other.id,
      name: localizedTalentName(other, locale),
      color: other.color,
      href: talentPath(locale, other.id),
      picture: PICTURES.get(other.id),
      debut: fillTemplate(t.debuted, { date: debutDay(other.debutDate, true) }),
      debutShort: fillTemplate(t.debuted, { date: debutDay(other.debutDate, false) }),
    }));
  const countPeople = (count: number) =>
    count === 1
      ? dict.talents.countOne
      : fillTemplate(dict.talents.countOther, { count: formatWholeCount(count, locale) });
  const matesProps = {
    heading: fillTemplate(f.mates.heading, {
      group: generation,
      count: countPeople(unitMates.length),
    }),
    mates: unitMates,
    all: {
      label: fillTemplate(f.mates.all, {
        group: generation,
        count: countPeople(unitMembers.length),
      }),
      group: generation,
      href: talentsHref(locale, { group: talent.generation }),
    },
  };

  return (
    <TalentTheme theme={talentTheme(talent.color)}>
      <PageContainer gap="md">
        {structuredData}
        {art[0] ? <Backdrop art={[art[0]]} tone="faint" /> : null}

        <TalentHero
          {...hero}
          stats={
            <TalentStatRow
              stats={phoneStats}
              label={t.statsAria}
              note={statsNote}
              channelNote={channelNote}
            />
          }
        />

        <TalentToc items={toc} label={f.toc.aria} />
        {/* A shared `…#moments` link: the page streams in after the browser has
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
              statsNote={statsNote}
              channelNote={channelNote}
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
            >
              <TalentUnitMates {...matesProps} layout="list" headingId="unit-mates-list" />
            </TalentSummary>
          </div>

          <div className="flex min-w-0 flex-1 flex-col gap-16 lg:gap-20">
            {shows.has('songs') && !hasSongs ? (
              // No song yet: the karaoke streams they sing in (#427), or that there are none.
              <PageSection id="songs" labelledBy="karaoke-heading">
                <TalentKaraoke
                  videos={karaoke}
                  newTab={f.newTab}
                  all={
                    showsKaraoke
                      ? {
                          label: fillTemplate(t.karaoke.all, {
                            count: formatWholeCount(singing.singing.karaoke, locale),
                          }),
                          href: talentMusicHref(musicTalentPath(locale, talentId), {
                            tab: 'karaoke',
                          }),
                        }
                      : null
                  }
                  headingId="karaoke-heading"
                  locale={locale}
                  labels={t.karaoke}
                  viewsLabel={t.views.count}
                />
              </PageSection>
            ) : null}
            {shows.has('songs') && hasSongs ? (
              // Both lists are headed; the first one shown names the section.
              <PageSection id="songs" labelledBy={showsTop ? 'top-songs' : 'recent-originals'}>
                <div className="flex flex-col gap-12">
                  {showsTop ? (
                    <TalentSongs
                      id="top-songs"
                      heading={t.topSongs}
                      videos={music.top}
                      empty={t.topSongsEmpty}
                      columns="three"
                      gains={songGains}
                      locale={locale}
                      labels={songLabels}
                    />
                  ) : null}
                  {showsOriginals ? (
                    <TalentSongs
                      id="recent-originals"
                      heading={t.recentOriginals}
                      videos={music.originals}
                      empty={t.recentOriginalsEmpty}
                      columns="four"
                      gains={songGains}
                      locale={locale}
                      labels={songLabels}
                    />
                  ) : null}
                  {hasOwnVideos || music.near.length > 0 ? (
                    <TalentNearMilestones
                      videos={music.near}
                      gains={songGains}
                      otherNear={cardNearMilestone}
                      locale={locale}
                      labels={songLabels}
                    />
                  ) : null}
                </div>
                <p className="-mt-4 text-[13px] text-muted" data-testid="talent-songs-note">
                  {t.songsNote}
                </p>
              </PageSection>
            ) : null}

            {shows.has('lives') ? (
              <PageSection id="lives" labelledBy="lives-heading">
                <TalentLives
                  name={talent.name}
                  upcoming={lives.upcoming.map(toLiveItem)}
                  past={lives.past.slice(0, PAST_LIVES).map(toLiveItem)}
                  allHref={livesPath(locale, { talentId })}
                  headingId="lives-heading"
                  labels={t.lives}
                />
              </PageSection>
            ) : null}

            {/* 再生数 (#386): views gained lately, week by week, and the most-viewed
              videos. Shown when they have their own videos, with a one-line empty
              state until the growth rollup has points. */}
            {shows.has('views') ? (
              <PageSection id="views" labelledBy="views-heading">
                <ViewsContent
                  talentId={talentId}
                  gains={viewGains}
                  videoCount={growth.videoCount}
                  pendingReason={pendingReason}
                  dict={dict}
                  locale={locale}
                />
              </PageSection>
            ) : null}

            {/* On a phone, the rest of a new talent's unit comes after the views (#427);
              on a PC it is in the summary. */}
            {unitMates.length > 0 ? (
              <div className="lg:hidden">
                <TalentUnitMates {...matesProps} layout="grid" headingId="unit-mates-grid" />
              </div>
            ) : null}

            {/* 盛り上がった動画 (#387): comment spikes and records in one list. */}
            {shows.has('moments') ? (
              <PageSection id="moments" labelledBy="moments-heading">
                <MomentsContent
                  talentId={talentId}
                  talentName={talent.name}
                  dict={dict}
                  locale={locale}
                />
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
                    generation:
                      c.generation &&
                      talentAffiliationLabel({ id: c.talentId, generation: c.generation }, locale),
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

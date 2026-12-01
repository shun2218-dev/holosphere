import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';

import { Backdrop } from '@/components/Backdrop/Backdrop';
import { CelebrationCalendar } from '@/components/CelebrationCalendar/CelebrationCalendar';
import { DevotionMeter } from '@/components/DevotionMeter/DevotionMeter';
import { GameCategoryTrends } from '@/components/GameCategoryTrends/GameCategoryTrends';
import { GrowthSparkline } from '@/components/GrowthSparkline/GrowthSparkline';
import { GrowthTrendChart } from '@/components/GrowthTrendChart/GrowthTrendChart';
import { RecentVideos } from '@/components/RecentVideos/RecentVideos';
import { ResonanceReplay } from '@/components/ResonanceReplay/ResonanceReplay';
import { TalentDirection } from '@/components/TalentDirection/TalentDirection';
import { TalentHero } from '@/components/TalentHero/TalentHero';
import { TalentSongs } from '@/components/TalentSongs/TalentSongs';
import { TalentTheme } from '@/components/TalentTheme/TalentTheme';
import { TrophyCase } from '@/components/TrophyCase/TrophyCase';
import { Badge } from '@/components/ui/Badge';
import { Card } from '@/components/ui/Card';
import { DashboardCard } from '@/components/ui/DashboardCard';
import { PageContainer } from '@/components/ui/PageContainer';
import { WordCloud } from '@/components/WordCloud/WordCloud';
import { findPenlight } from '@/data/penlight-colors';
import type { TalentMilestone } from '@/db/mappers';
import {
  getDevotionIndex,
  getTalentGrowth,
  getTalentMilestones,
  getTalentMusic,
  getTalentPageData,
  getTalentRecentStreams,
  getTalentReplay,
  getTalents,
  getTalentTerms,
} from '@/db/queries';
import { branchPath } from '@/domain/branch/branch-param';
import { CATEGORY_COLORS, CATEGORY_LABELS } from '@/domain/tag/category-trends';
import { tagPath } from '@/domain/tag/tag-url';
import { buildContentMix } from '@/domain/talent/content-mix';
import { buildDevotionTrend } from '@/domain/talent/devotion';
import { talentTheme } from '@/domain/talent/talent-theme';
import { musicTalentPath, talentPath, talentsHref } from '@/domain/talent/talent-url';
import { buildWordCloudLayout } from '@/domain/talent/word-cloud';
import { BRANCH_LABELS } from '@/domain/types';
import { isShorts } from '@/domain/video/music';
import { musicHrefAt } from '@/domain/video/video-url';
import { DEFAULT_LOCALE, isLocale, type Locale, localeAlternates } from '@/i18n/config';
import { localizedGenerationLabel } from '@/i18n/generation-label';
import { getDictionary } from '@/i18n/get-dictionary';
import type { Dictionary } from '@/i18n/types';
import { SITE_NAME } from '@/site';
import { formatMinutes } from '@/utils/format';
import { fillTemplate } from '@/utils/template';

interface PageParams {
  params: Promise<{ lang: string; talentId: string }>;
  /** `?m=<kind>` selects which milestone's OG image the share card unfurls. */
  searchParams: Promise<{ m?: string }>;
}

/**
 * The milestone's formatted datum for the share card — only the most-viewed kind
 * carries a numeric value (mirrors `TrophyCase`); `null` otherwise or when hidden.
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

// Deliberately NO `generateStaticParams`: prerendering an oshi page per talent
// per locale (~150 paths) made the build scale with both the roster and the
// dataset — each path re-derives its aggregates over every stream — and the
// accumulated prerender output is what overflowed V8's string limit on
// Vercel's single-worker build machine. Rendered on demand instead; the
// `use cache` reads make that first hit cheap and the result is cached on the
// same `cacheLife` window as the dashboards.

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
  // by the Trophy Case Share button), else the first (most-viewed comes first). The
  // milestones read is cached + talent-tagged, so this adds no extra DB cost.
  const milestones = await getTalentMilestones(talentId);
  const featured =
    (requestedKind && milestones.find((m) => m.kind === requestedKind)) || milestones[0] || null;
  const ogImage = featured
    ? milestoneOgPath(talent.name, featured, locale, dict.trophyCase.views)
    : undefined;

  // Page <title> is the bare talent name; the layout template brands it
  // (`Pekora — HoloSphere`). Social cards use the richer, self-contained title.
  const pageTitle = talent.name;
  const brandedTitle = `${talent.name} — ${dict.meta.talentTitleSuffix}`;
  const description = fillTemplate(dict.meta.talentDescription, { name: talent.name });

  return {
    title: pageTitle,
    description,
    alternates: localeAlternates(locale, `/talents/${talentId}`),
    openGraph: {
      title: brandedTitle,
      description,
      type: 'website',
      siteName: SITE_NAME,
      locale: locale === 'ja' ? 'ja_JP' : 'en_US',
      url: talentPath(locale, talentId),
      images: ogImage ? [{ url: ogImage, width: 1200, height: 630, alt: brandedTitle }] : undefined,
    },
    twitter: {
      card: 'summary_large_image',
      title: brandedTitle,
      description,
      images: ogImage ? [ogImage] : undefined,
    },
  };
}

const labelClass = 'text-xs uppercase tracking-wide text-muted';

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

async function ReplayContent({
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
  const replay = await getTalentReplay(talentId);
  return (
    <ResonanceReplay
      replay={replay}
      talentName={talentName}
      labels={dict.resonanceReplay}
      locale={locale}
    />
  );
}

async function TrophyContent({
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
  const milestones = await getTalentMilestones(talentId);
  return (
    <TrophyCase
      milestones={milestones}
      labels={dict.trophyCase}
      locale={locale}
      talentName={talentName}
    />
  );
}

async function WordCloudContent({ talentId, dict }: { talentId: string; dict: Dictionary }) {
  const terms = await getTalentTerms(talentId);
  // Word-cloud geometry is pure and deterministic — built on the server so no layout math
  // (or raw terms) crosses into the client.
  return <WordCloud layout={buildWordCloudLayout(terms)} labels={dict.wordCloud} />;
}

async function GrowthContent({
  talentId,
  dict,
  locale,
}: {
  talentId: string;
  dict: Dictionary;
  locale: Locale;
}) {
  const growth = await getTalentGrowth(talentId);
  return (
    <>
      <div className="lg:hidden">
        <GrowthSparkline series={growth} labels={dict.growthChart} locale={locale} />
      </div>
      <div className="hidden lg:block">
        <GrowthTrendChart series={growth} labels={dict.growthChart} locale={locale} />
      </div>
    </>
  );
}

async function DevotionMeterContent({
  talentId,
  dict,
  locale,
}: {
  talentId: string;
  dict: Dictionary;
  locale: Locale;
}) {
  const [devotion, growth] = await Promise.all([
    getDevotionIndex(talentId),
    getTalentGrowth(talentId),
  ]);
  // Devotion trend reuses the already-loaded growth series (no extra history read):
  // combined likes-and-comments density per day, derived on the server, null-safe.
  const devotionTrend = buildDevotionTrend(growth);
  return (
    <DevotionMeter
      warmth={devotion.warmth}
      conversation={devotion.conversation}
      warmthSampleSize={devotion.warmthSampleSize}
      conversationSampleSize={devotion.conversationSampleSize}
      videoCount={devotion.videoCount}
      trend={devotionTrend}
      computedAt={devotion.computedAt}
      labels={dict.devotion}
      locale={locale}
    />
  );
}

async function MostLovedContent({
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
  const devotion = await getDevotionIndex(talentId);
  if (!devotion.topVideo) return null;
  const t = dict.talent;
  return (
    <DashboardCard
      padding="sm"
      className="lg:col-span-2"
      heading={t.mostLovedHeading}
      sub={fillTemplate(t.mostLovedSub, { name: talentName })}
    >
      <DevotionMeter
        variant="compact"
        warmth={devotion.topVideo.warmth}
        conversation={devotion.topVideo.conversation}
        labels={dict.devotion}
        locale={locale}
        caption={
          <a
            href={`https://www.youtube.com/watch?v=${devotion.topVideo.videoId}`}
            target="_blank"
            rel="noopener noreferrer"
            className="text-sm font-semibold text-white/90 hover:text-white hover:underline"
          >
            {devotion.topVideo.title}
          </a>
        }
      />
    </DashboardCard>
  );
}

/**
 * The Recent Videos strip (#226). A light, bounded per-talent read
 * (`getTalentRecentStreams`) whose thumbnails are derived from the video ids —
 * no YouTube API quota and no request-path fetching.
 */
async function RecentVideosContent({
  talentId,
  dict,
  locale,
}: {
  talentId: string;
  dict: Dictionary;
  locale: Locale;
}) {
  const videos = await getTalentRecentStreams(talentId);
  return <RecentVideos videos={videos} labels={dict.talent.recentVideos} locale={locale} />;
}

/**
 * Static shell + streamed content: with no `generateStaticParams`, the params
 * only exist at request time, and Cache Components requires such request-bound
 * work to live under a `<Suspense>` boundary (see the "blocking-route" build
 * error). The fallback is a minimal skeleton in the page's frame.
 */
export default function TalentAnalyticsPage({ params }: PageParams) {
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

async function TalentAnalytics({ params }: { params: PageParams['params'] }) {
  const { lang, talentId } = await params;
  const locale = isLocale(lang) ? lang : DEFAULT_LOCALE;
  const dict = await getDictionary(locale);
  const t = dict.talent;

  // An unknown id stops here, on the cached roster, before any read of its videos.
  const roster = await getTalents();
  if (!roster.some((entry) => entry.id === talentId)) notFound();

  // The top of the page waits for three scoped `use cache` reads, started together:
  // the derived profile (with the yearly trends), their songs and pictures, and
  // their recent videos (a picture for someone without music). Streaming the
  // pictures in later would move the page. Every other board streams below.
  // Components only get pre-aggregated props, never raw stream rows.
  const [data, music, recent] = await Promise.all([
    getTalentPageData(talentId, locale),
    getTalentMusic(talentId),
    getTalentRecentStreams(talentId),
  ]);
  if (!data) notFound();
  const { profile, hostedTrends, direction } = data;
  const talent = profile.talent;

  const art =
    music.art.length > 0
      ? music.art
      : recent.slice(0, 1).map((video) => ({ videoId: video.id, vertical: isShorts(video) }));
  const hasSongLists = music.top.length > 0 || music.originals.length > 0;
  const songsNote = music.statsSince
    ? fillTemplate(t.songsNote, {
        date: new Intl.DateTimeFormat(locale, {
          year: 'numeric',
          month: 'long',
          day: 'numeric',
        }).format(new Date(music.statsSince)),
      })
    : t.songsNoteNoDate;
  // A date without a time: read it as UTC, so it never moves by a day.
  const debutDate = new Intl.DateTimeFormat(locale, {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(talent.debutDate));

  const penlight = findPenlight(talentId);

  const contentMix = buildContentMix(profile.categories);

  const stats: { label: string; value: string }[] = [
    { label: t.statHostedStreams, value: `${profile.hostedStreamCount}` },
    { label: t.statTotalAirtime, value: formatMinutes(profile.hostedMinutes) },
    {
      label: t.statAvgPerStream,
      value: profile.avgMinutes === null ? '—' : formatMinutes(profile.avgMinutes),
    },
    { label: t.statAppearances, value: `${profile.appearanceCount}` },
  ];

  return (
    <TalentTheme theme={talentTheme(talent.color)}>
      <PageContainer gap="md">
        {art[0] ? <Backdrop art={[art[0]]} tone="faint" /> : null}

        {/* "Back" returns to the Talents directory, the parent of every talent
          (epic #222). */}
        <TalentHero
          name={talent.name}
          branch={{
            label: BRANCH_LABELS[profile.branch],
            href: branchPath(locale, profile.branch),
          }}
          generation={localizedGenerationLabel(talent.generation, locale)}
          separator={t.direction.separator}
          debut={fillTemplate(t.debuted, { date: debutDate })}
          penlight={
            penlight
              ? fillTemplate(t.penlight.line, {
                  color: t.penlight.colors[penlight.color],
                  fes: penlight.fes,
                })
              : null
          }
          back={{ label: t.backToTalents, href: talentsHref(locale) }}
          songs={
            music.songsFilter
              ? {
                  label: t.songsLink,
                  href: musicHrefAt(musicTalentPath(locale, talentId), music.songsFilter),
                }
              : null
          }
          art={art}
        />

        {direction || hasSongLists ? (
          <div className="mt-3 mb-8 flex flex-col gap-16 lg:mt-8">
            <TalentDirection direction={direction} locale={locale} labels={t.direction} />
            <TalentSongs
              id="top-songs"
              heading={t.topSongs}
              videos={music.top}
              columns="three"
              locale={locale}
              labels={dict.music.card}
            />
            <TalentSongs
              id="recent-originals"
              heading={t.recentOriginals}
              videos={music.originals}
              columns="four"
              locale={locale}
              labels={dict.music.card}
            />
            {hasSongLists ? (
              <p className="-mt-10 text-[13px] text-muted" data-testid="talent-songs-note">
                {songsNote}
              </p>
            ) : null}
          </div>
        ) : null}

        <section className="grid grid-cols-2 gap-4 sm:grid-cols-4" aria-label={t.statsAria}>
          {stats.map((stat) => (
            <Card key={stat.label} padding="sm" data-testid={`stat-${stat.label}`}>
              <p className={labelClass}>{stat.label}</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums">{stat.value}</p>
            </Card>
          ))}
        </section>

        {/* Recent videos (#226) — what the talent actually made, with thumbnails,
          so the page opens on content rather than only aggregate charts. Sits
          fairly high on the page and streams like every other params-bound section. */}
        {profile.hostedStreamCount > 0 && (
          <DashboardCard
            padding="sm"
            heading={t.recentVideos.heading}
            sub={fillTemplate(t.recentVideos.sub, { name: talent.name })}
          >
            <Suspense fallback={<CardSkeleton />}>
              <RecentVideosContent talentId={talentId} dict={dict} locale={locale} />
            </Suspense>
          </DashboardCard>
        )}

        {profile.hostedStreamCount === 0 ? (
          <Card as="p" padding="sm" className="text-sm text-muted">
            {fillTemplate(t.noHostedStreams, { name: talent.name })}
          </Card>
        ) : (
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
            {/* Resonance Replay (#134, epic #131 "The Time Machine") — the flagship, scrubbable,
              chapter-annotated replay of the talent's journey. Reads the cached, per-talent
              `talent_replay` rollup (no request-path computation); shows an encouraging empty
              state until the metrics sweep has populated enough history. Lead the page with it. */}
            <DashboardCard
              padding="sm"
              className="lg:col-span-2"
              heading={t.replayHeading}
              sub={fillTemplate(t.replaySub, { name: talent.name })}
            >
              <Suspense fallback={<CardSkeleton />}>
                <ReplayContent
                  talentId={talentId}
                  talentName={talent.name}
                  dict={dict}
                  locale={locale}
                />
              </Suspense>
            </DashboardCard>

            <DashboardCard
              padding="sm"
              className="lg:col-span-2"
              heading={t.trophyCaseHeading}
              sub={fillTemplate(t.trophyCaseSub, { name: talent.name })}
            >
              <Suspense fallback={<CardSkeleton />}>
                <TrophyContent
                  talentId={talentId}
                  talentName={talent.name}
                  dict={dict}
                  locale={locale}
                />
              </Suspense>
            </DashboardCard>

            <DashboardCard
              padding="sm"
              heading={t.contentMixHeading}
              sub={fillTemplate(t.contentMixSub, { name: talent.name })}
            >
              <div
                className="flex h-3 w-full overflow-hidden rounded-full bg-white/5"
                role="img"
                aria-label={`${t.contentMixHeading}: ${contentMix
                  .map((c) => `${CATEGORY_LABELS[c.category]} ${c.count}`)
                  .join(', ')}`}
              >
                {contentMix.map((c) => (
                  <div
                    key={c.category}
                    style={{
                      width: `${c.percent}%`,
                      backgroundColor: CATEGORY_COLORS[c.category],
                    }}
                  />
                ))}
              </div>
              <ul className="mt-4 flex flex-col gap-2">
                {contentMix.map((c) => (
                  <li key={c.category} className="flex items-center gap-2 text-sm">
                    <span
                      aria-hidden="true"
                      className="h-2.5 w-2.5 shrink-0 rounded-sm"
                      style={{ backgroundColor: CATEGORY_COLORS[c.category] }}
                    />
                    <span className="flex-1 text-white/80">{CATEGORY_LABELS[c.category]}</span>
                    <span className="tabular-nums text-muted">
                      {c.count} · {formatMinutes(c.minutes)}
                    </span>
                  </li>
                ))}
              </ul>
            </DashboardCard>

            <DashboardCard padding="sm" heading={t.topGamesHeading} sub={t.topGamesSub}>
              {profile.topGames.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted">{t.topGamesEmpty}</p>
              ) : (
                <ul className="flex flex-wrap gap-2">
                  {profile.topGames.map((g) => (
                    <li key={g.tag}>
                      {/* A game a talent streams is a tag you can open (#253): the
                        obvious next question is "who else streams this?". */}
                      <Link
                        href={tagPath(locale, g.tag)}
                        data-testid={`top-game-${g.tag}`}
                        className="rounded-full transition hover:brightness-125 motion-reduce:transition-none"
                      >
                        <Badge>
                          <span>{g.tag}</span>
                          <span className="tabular-nums text-muted">×{g.count}</span>
                        </Badge>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </DashboardCard>

            <DashboardCard
              padding="sm"
              className="lg:col-span-2"
              heading={t.wordCloudHeading}
              sub={fillTemplate(t.wordCloudSub, { name: talent.name })}
            >
              <Suspense fallback={<CardSkeleton />}>
                <WordCloudContent talentId={talentId} dict={dict} />
              </Suspense>
            </DashboardCard>

            <DashboardCard
              padding="sm"
              className="lg:col-span-2"
              heading={t.activityHeading}
              sub={fillTemplate(t.activitySub, { name: talent.name })}
            >
              <GameCategoryTrends
                trendsByGranularity={hostedTrends}
                locale={locale}
                labels={dict.categoryTrends.chart}
              />
            </DashboardCard>

            {/* Growth & trends — the same scoped `getTalentGrowth` series, rendered two
              ways by viewport. Below `lg`: the lightweight pure-SVG sparkline (§3.3),
              zero chart JS for Persona A's phone. At `lg`+: the rich Recharts chart
              (§3.6), whose loader `matchMedia`-gates the chunk so it's never fetched
              on mobile (the load-bearing half of the bundle guardrail). */}
            <DashboardCard
              padding="sm"
              className="lg:col-span-2"
              heading={t.growthHeading}
              sub={fillTemplate(t.growthSub, { name: talent.name })}
            >
              <Suspense fallback={<CardSkeleton />}>
                <GrowthContent talentId={talentId} dict={dict} locale={locale} />
              </Suspense>
            </DashboardCard>

            {/* Devotion Index (#112) — engagement *density* (likes/views + comments/views),
              the same scoped data rendered twice: the per-talent aggregate meter with the
              historical trend, and (when one qualifies) the most-loved single upload. Both
              null-safe — a hidden count omits its texture, never a fabricated 0%. */}
            <DashboardCard
              padding="sm"
              className="lg:col-span-2"
              heading={t.devotionHeading}
              sub={fillTemplate(t.devotionSub, { name: talent.name })}
            >
              <Suspense fallback={<CardSkeleton />}>
                <DevotionMeterContent talentId={talentId} dict={dict} locale={locale} />
              </Suspense>
            </DashboardCard>

            {/* Most-loved single upload — conditional on a qualifying video; streams independently
              (fallback `null` so nothing renders until it resolves, matching the prior conditional).
              Reads the same `use cache` devotion slice as the meter above, so no extra query. */}
            <Suspense fallback={null}>
              <MostLovedContent
                talentId={talentId}
                talentName={talent.name}
                dict={dict}
                locale={locale}
              />
            </Suspense>

            <DashboardCard
              padding="sm"
              heading={t.collaboratorsHeading}
              sub={fillTemplate(t.collaboratorsSub, { name: talent.name })}
            >
              {profile.collaborators.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted">{t.collaboratorsEmpty}</p>
              ) : (
                <ul className="flex flex-col gap-1">
                  {profile.collaborators.map((c) => (
                    <li key={c.talentId}>
                      <Link
                        href={talentPath(locale, c.talentId)}
                        data-testid={`collaborator-${c.talentId}`}
                        className="flex items-center gap-3 rounded-lg px-2 py-1.5 transition hover:bg-white/5"
                      >
                        <span
                          aria-hidden="true"
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: c.color }}
                        />
                        <span className="flex-1 text-sm text-white/90">{c.name}</span>
                        <span className="text-xs tabular-nums text-muted">
                          {c.sharedStreams} {c.sharedStreams === 1 ? t.streamOne : t.streamOther}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </DashboardCard>

            <DashboardCard padding="sm" heading={t.celebrationsHeading} sub={t.celebrationsSub}>
              <CelebrationCalendar
                talents={[talent]}
                markerColor="var(--hs-accent)"
                horizonDays={366}
                labels={dict.celebrationCalendar}
                locale={locale}
              />
            </DashboardCard>
          </div>
        )}
      </PageContainer>
    </TalentTheme>
  );
}

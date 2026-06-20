import type { Metadata } from 'next';

import { ActivityHeatmap } from '@/components/ActivityHeatmap/ActivityHeatmap';
import { AirtimeLeaderboard } from '@/components/AirtimeLeaderboard/AirtimeLeaderboard';
import { BranchMatrix } from '@/components/BranchMatrix/BranchMatrix';
import { CelebrationCalendar } from '@/components/CelebrationCalendar/CelebrationCalendar';
import { Comeback, type ComebackRow } from '@/components/Comeback/Comeback';
import { CrystalBall, type CrystalBallRow } from '@/components/CrystalBall/CrystalBall';
import { EngagementByTag } from '@/components/EngagementByTag/EngagementByTag';
import { FandomPulse } from '@/components/FandomPulse/FandomPulse';
import { GameCategoryTrends } from '@/components/GameCategoryTrends/GameCategoryTrends';
import { NowRising, type NowRisingRow } from '@/components/NowRising/NowRising';
import { DashboardCard } from '@/components/ui/DashboardCard';
import { PageContainer } from '@/components/ui/PageContainer';
import { PageHeader } from '@/components/ui/PageHeader';
import {
  getAnalyticsSnapshots,
  getComebacks,
  getDataset,
  getFandomPulse,
  getNowRising,
  getPredictions,
} from '@/db/queries';
import { activityHeatmapFromSnapshot, buildEngagementBars } from '@/domain/analytics';
import { buildBranchMatrixByYear } from '@/domain/branch-matrix';
import { buildCategoryTrends } from '@/domain/category-trends';
import { buildActivityHeatmap } from '@/domain/heatmap';
import { buildAirtimeLeaderboard } from '@/domain/leaderboard';
import { DEFAULT_LOCALE, isLocale, localeAlternates } from '@/i18n/config';
import { getDictionary } from '@/i18n/get-dictionary';
import { localizeTalentNames } from '@/i18n/talent-name';
import { fillTemplate } from '@/utils/template';

interface PageParams {
  params: Promise<{ lang: string }>;
}

export async function generateMetadata({ params }: PageParams): Promise<Metadata> {
  const { lang } = await params;
  const locale = isLocale(lang) ? lang : DEFAULT_LOCALE;
  const dict = await getDictionary(locale);
  // Bare segment title — the layout template brands it (`Analytics — HoloSphere`).
  // OG/Twitter are intentionally NOT redefined here so this page inherits the
  // layout's brand block + the root file-based card; `og:title`/`og:description`
  // fall back to this `title`/`description` automatically.
  return {
    title: dict.meta.analyticsTitle,
    description: dict.meta.analyticsDescription,
    alternates: localeAlternates(locale, '/analytics'),
  };
}

export default async function AnalyticsPage({ params }: PageParams) {
  const { lang } = await params;
  const locale = isLocale(lang) ? lang : DEFAULT_LOCALE;
  const dict = await getDictionary(locale);
  const t = dict.analytics;

  // Reuses the same hourly-cached read as the homepage — the dashboards add no
  // new database load; every aggregation is derived in-memory from this dataset
  // HERE, on the server. Client components must receive these small prebuilt
  // aggregates, never the raw stream rows — props to a client component are
  // serialized into the page payload, and at ~70k streams the raw rows once
  // bloated this page's prerendered HTML to ~23MB.
  const [{ talents: roster, streams }, snapshots, nowRising, fandomPulse, comebacks, predictions] =
    await Promise.all([
      getDataset(),
      getAnalyticsSnapshots(),
      getNowRising(),
      getFandomPulse(),
      getComebacks(),
      getPredictions(),
    ]);
  // Resolve display names for the active locale here, per request and outside the
  // cached read, so the localized name flows through the leaderboard and the
  // celebration calendar without touching the pure builders or client components.
  const talents = localizeTalentNames(roster, locale);
  // Enrich the curated Now Rising entries with each talent's localized name + brand
  // color (the snapshot stores only the talent id, never stale display fields). The
  // rank is the entry's position in the z-ranked top-N; a missing talent is dropped
  // (flatMap) without shifting the remaining ranks. Only this curated, bounded list —
  // never raw history — reaches the client.
  const talentsById = new Map(talents.map((talent) => [talent.id, talent]));
  const nowRisingRows: NowRisingRow[] = nowRising.entries.flatMap((entry, index) => {
    const talent = talentsById.get(entry.talentId);
    if (!talent) return [];
    return [
      {
        rank: index + 1,
        videoId: entry.videoId,
        talentId: entry.talentId,
        talentName: talent.name,
        talentColor: talent.color,
        title: entry.title,
        viewsPerDay: entry.viewsPerDay,
        spark: entry.spark,
      },
    ];
  });
  // Enrich the curated Comeback entries the same way (the snapshot stores only the talent id). A
  // missing talent is dropped (flatMap) without shifting the remaining ranks; only this curated,
  // bounded list — never raw history — reaches the client.
  const comebackRows: ComebackRow[] = comebacks.entries.flatMap((entry, index) => {
    const talent = talentsById.get(entry.talentId);
    if (!talent) return [];
    return [
      {
        rank: index + 1,
        videoId: entry.videoId,
        talentId: entry.talentId,
        talentName: talent.name,
        talentColor: talent.color,
        title: entry.title,
        viewsPerDay: entry.viewsPerDay,
        surgeRatio: entry.surgeRatio,
        ageDays: entry.ageDays,
        spark: entry.spark,
      },
    ];
  });
  // Enrich the curated Crystal Ball entries the same way (the snapshot stores only the talent id).
  // A missing talent is dropped (flatMap); only this curated, bounded board — never raw history —
  // reaches the client. The ETA stays the honest range the nightly job computed (never an exact date).
  const crystalBallRows: CrystalBallRow[] = predictions.entries.flatMap((entry) => {
    const talent = talentsById.get(entry.talentId);
    if (!talent) return [];
    return [
      {
        videoId: entry.videoId,
        talentId: entry.talentId,
        talentName: talent.name,
        talentColor: talent.color,
        title: entry.title,
        currentViews: entry.currentViews,
        targetMilestone: entry.targetMilestone,
        progress: entry.progress,
        viewsPerDay: entry.viewsPerDay,
        etaDaysSoonest: entry.etaDaysSoonest,
        etaDaysLatest: entry.etaDaysLatest,
      },
    ];
  });
  // The Activity Heatmap now reads the curated `activity_heatmap` snapshot (UI_SPEC
  // §3.4) — a precomputed JSONB row, not a per-render whole-dataset derivation —
  // falling back to the in-memory build only if the snapshot is ever absent.
  const heatmap = snapshots.activityHeatmap
    ? activityHeatmapFromSnapshot(snapshots.activityHeatmap)
    : buildActivityHeatmap(streams);
  const engagement = buildEngagementBars(snapshots.tagEngagement);
  const heatmapAsOf =
    snapshots.activityHeatmap && snapshots.computedAt
      ? fillTemplate(t.liveClock.dataAsOf, {
          date: new Intl.DateTimeFormat(locale, {
            year: 'numeric',
            month: 'short',
            day: 'numeric',
          }).format(new Date(snapshots.computedAt)),
        })
      : null;
  const trendsByGranularity = {
    week: buildCategoryTrends(streams, 'week'),
    month: buildCategoryTrends(streams, 'month'),
    year: buildCategoryTrends(streams, 'year'),
  };
  const matrixByYear = buildBranchMatrixByYear(talents, streams);
  const leaderboard = buildAirtimeLeaderboard(talents, streams);

  return (
    <PageContainer>
      <PageHeader title={t.title} intro={t.intro} />

      <section
        className="grid grid-cols-1 gap-6 sm:gap-8 lg:grid-cols-2"
        aria-label="Analytics dashboards"
      >
        <DashboardCard
          className="lg:col-span-2"
          heading={t.fandomPulse.heading}
          sub={t.fandomPulse.sub}
          tooltip={{
            label: t.fandomPulse.tooltipLabel,
            children: (
              <>
                <p className="mb-2 text-sm font-semibold text-white">
                  {t.fandomPulse.tooltipTitle}
                </p>
                <ul className="space-y-1.5">
                  <li>{t.fandomPulse.bullet1}</li>
                  <li>{t.fandomPulse.bullet2}</li>
                  <li>{t.fandomPulse.bullet3}</li>
                </ul>
              </>
            ),
          }}
        >
          <FandomPulse
            points={fandomPulse.points}
            computedAt={fandomPulse.computedAt}
            labels={dict.fandomPulse}
            locale={locale}
          />
        </DashboardCard>

        <DashboardCard
          className="lg:col-span-2"
          heading={t.nowRising.heading}
          sub={t.nowRising.sub}
          tooltip={{
            label: t.nowRising.tooltipLabel,
            children: (
              <>
                <p className="mb-2 text-sm font-semibold text-white">{t.nowRising.tooltipTitle}</p>
                <ul className="space-y-1.5">
                  <li>{t.nowRising.bullet1}</li>
                  <li>{t.nowRising.bullet2}</li>
                  <li>{t.nowRising.bullet3}</li>
                </ul>
              </>
            ),
          }}
        >
          <NowRising
            rows={nowRisingRows}
            computedAt={nowRising.computedAt}
            labels={dict.nowRising}
            locale={locale}
          />
        </DashboardCard>

        <DashboardCard
          className="lg:col-span-2"
          heading={t.comeback.heading}
          sub={t.comeback.sub}
          tooltip={{
            label: t.comeback.tooltipLabel,
            children: (
              <>
                <p className="mb-2 text-sm font-semibold text-white">{t.comeback.tooltipTitle}</p>
                <ul className="space-y-1.5">
                  <li>{t.comeback.bullet1}</li>
                  <li>{t.comeback.bullet2}</li>
                  <li>{t.comeback.bullet3}</li>
                </ul>
              </>
            ),
          }}
        >
          <Comeback
            rows={comebackRows}
            computedAt={comebacks.computedAt}
            labels={dict.comeback}
            locale={locale}
          />
        </DashboardCard>

        <DashboardCard
          className="lg:col-span-2"
          heading={t.crystalBall.heading}
          sub={t.crystalBall.sub}
          tooltip={{
            label: t.crystalBall.tooltipLabel,
            children: (
              <>
                <p className="mb-2 text-sm font-semibold text-white">
                  {t.crystalBall.tooltipTitle}
                </p>
                <ul className="space-y-1.5">
                  <li>{t.crystalBall.bullet1}</li>
                  <li>{t.crystalBall.bullet2}</li>
                  <li>{t.crystalBall.bullet3}</li>
                </ul>
              </>
            ),
          }}
        >
          <CrystalBall
            rows={crystalBallRows}
            computedAt={predictions.computedAt}
            labels={dict.crystalBall}
            locale={locale}
          />
        </DashboardCard>

        <DashboardCard
          className="lg:col-span-2"
          heading={t.liveClock.heading}
          sub={t.liveClock.sub}
          tooltip={{
            label: t.liveClock.tooltipLabel,
            children: (
              <>
                <p className="mb-2 text-sm font-semibold text-white">{t.liveClock.tooltipTitle}</p>
                <ul className="space-y-1.5">
                  <li>{t.liveClock.bullet1}</li>
                  <li>{t.liveClock.bullet2}</li>
                  <li>{t.liveClock.bullet3}</li>
                </ul>
              </>
            ),
          }}
        >
          <ActivityHeatmap heatmap={heatmap} />
          {heatmapAsOf && (
            <p className="mt-3 text-xs text-white/40" data-testid="heatmap-as-of">
              {heatmapAsOf}
            </p>
          )}
        </DashboardCard>

        <DashboardCard
          className="lg:col-span-2"
          heading={t.categoryTrends.heading}
          sub={t.categoryTrends.sub}
          tooltip={{
            label: t.categoryTrends.tooltipLabel,
            children: (
              <>
                <p className="mb-2 text-sm font-semibold text-white">
                  {t.categoryTrends.tooltipTitle}
                </p>
                <ul className="space-y-1.5">
                  <li>{t.categoryTrends.bullet1}</li>
                  <li>{t.categoryTrends.bullet2}</li>
                  <li>{t.categoryTrends.bullet3}</li>
                </ul>
              </>
            ),
          }}
        >
          <GameCategoryTrends trendsByGranularity={trendsByGranularity} />
        </DashboardCard>

        <DashboardCard
          className="lg:col-span-2"
          heading={t.engagement.heading}
          sub={t.engagement.sub}
          tooltip={{
            label: t.engagement.tooltipLabel,
            children: (
              <>
                <p className="mb-2 text-sm font-semibold text-white">{t.engagement.tooltipTitle}</p>
                <ul className="space-y-1.5">
                  <li>{t.engagement.bullet1}</li>
                  <li>{t.engagement.bullet2}</li>
                  <li>{t.engagement.bullet3}</li>
                </ul>
              </>
            ),
          }}
        >
          <EngagementByTag
            layout={engagement}
            computedAt={snapshots.computedAt}
            labels={dict.engagementByTag}
            locale={locale}
          />
        </DashboardCard>

        <DashboardCard
          heading={t.crossBranch.heading}
          sub={t.crossBranch.sub}
          tooltip={{
            label: t.crossBranch.tooltipLabel,
            children: (
              <>
                <p className="mb-2 text-sm font-semibold text-white">
                  {t.crossBranch.tooltipTitle}
                </p>
                <ul className="space-y-1.5">
                  <li>{t.crossBranch.bullet1}</li>
                  <li>{t.crossBranch.bullet2}</li>
                  <li>{t.crossBranch.bullet3}</li>
                </ul>
              </>
            ),
          }}
        >
          <BranchMatrix matrixByYear={matrixByYear} />
        </DashboardCard>

        <DashboardCard heading={t.celebrations.heading} sub={t.celebrations.sub}>
          <CelebrationCalendar
            talents={talents}
            labels={dict.celebrationCalendar}
            locale={locale}
          />
        </DashboardCard>

        <DashboardCard
          className="lg:col-span-2"
          heading={t.leaderboard.heading}
          sub={t.leaderboard.sub}
        >
          <AirtimeLeaderboard entries={leaderboard} />
        </DashboardCard>
      </section>
    </PageContainer>
  );
}

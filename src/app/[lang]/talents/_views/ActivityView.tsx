import { ActivityHeatmap } from '@/components/ActivityHeatmap/ActivityHeatmap';
import { AirtimeLeaderboard } from '@/components/AirtimeLeaderboard/AirtimeLeaderboard';
import { BranchMatrix } from '@/components/BranchMatrix/BranchMatrix';
import { CelebrationCalendar } from '@/components/CelebrationCalendar/CelebrationCalendar';
import { Comeback, type ComebackRow } from '@/components/Comeback/Comeback';
import { CrystalBall, type CrystalBallRow } from '@/components/CrystalBall/CrystalBall';
import { FandomPulse } from '@/components/FandomPulse/FandomPulse';
import { NowRising, type NowRisingRow } from '@/components/NowRising/NowRising';
import { DashboardCard } from '@/components/ui/DashboardCard';
import { PageHeader } from '@/components/ui/PageHeader';
import {
  getAirtimeTotals,
  getAnalyticsSnapshots,
  getBranchMatrix,
  getComebacks,
  getFandomPulse,
  getNowRising,
  getPredictions,
  getTalents,
} from '@/db/queries';
import { activityHeatmapFromSnapshot } from '@/domain/analytics';
import { emptyBranchMatrixByYear } from '@/domain/branch/branch-matrix';
import { buildActivityHeatmap } from '@/domain/heatmap';
import { airtimeLeaderboardFromTotals } from '@/domain/talent/leaderboard';
import { talentPath } from '@/domain/talent/talent-url';
import { withObjectRefs } from '@/domain/view/board-rows';
import type { Locale } from '@/i18n/config';
import { getDictionary } from '@/i18n/get-dictionary';
import { localizeTalentNames } from '@/i18n/talent-name';
import { fillTemplate } from '@/utils/template';

/**
 * The **activity** presentation of the talent collection: how the roster is
 * moving right now — airtime, cross-branch collaboration, rising and
 * resurfacing streams, milestone countdowns, the fandom pulse, the weekly
 * rhythm, and what is being celebrated.
 *
 * Lived at `/analytics` until the OOUI restructure — a route named after a
 * purpose rather than an object, which is why six views of the roster, two
 * views of tags and a calendar all ended up on one page. The tag-axis boards
 * moved to `/tags` (#260); what remains here is about the talents, so it is a
 * view of the talent collection (`docs/OOUI_MODEL.md` §3.1). `/analytics` now
 * 308s to `/talents?view=activity`.
 */
export async function ActivityView({ locale }: { locale: Locale }) {
  const dict = await getDictionary(locale);
  const t = dict.analytics;

  // Every read on this page is now LIGHT: the talent roster (a small table) plus one
  // precomputed JSONB row per board. The cross-branch matrix and the airtime leaderboard
  // used to derive themselves from the whole ~83k-row `streams` table on every request —
  // streamed behind `<Suspense>` so they did not block, but still paid in full on each
  // cold serverless instance, since `use cache` does not survive between invocations
  // (ARCHITECTURE §3.2). The nightly job precomputes them now (#190). Client components
  // still receive only small prebuilt aggregates, never raw stream rows (at ~70k streams
  // the raw rows once bloated this page's prerendered HTML to ~23MB).
  const [snapshots, branchMatrix, airtime, nowRising, fandomPulse, comebacks, predictions, roster] =
    await Promise.all([
      getAnalyticsSnapshots(),
      getBranchMatrix(),
      getAirtimeTotals(),
      getNowRising(),
      getFandomPulse(),
      getComebacks(),
      getPredictions(),
      getTalents(),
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
  // Resolve the curated snapshot entries — which store only object *ids*, never stale display
  // fields — into the refs the boards render through. `withObjectRefs` drops an entry whose talent
  // is missing from the roster without shifting the ranks below it, and derives the watch URL, so
  // all three boards share one enrichment instead of three hand-written copies. Only these
  // curated, bounded lists — never raw history — reach the client.
  const talentsById = new Map(talents.map((talent) => [talent.id, talent]));
  // Every talent named on this dashboard links to their own page — the drill-in
  // UI_SPEC principle 4 asks for, and what these boards were missing entirely.
  const talentLink = { talentHref: (talentId: string) => talentPath(locale, talentId) };
  const nowRisingRows: NowRisingRow[] = withObjectRefs(
    nowRising.entries,
    talentsById,
    talentLink,
  ).map(({ entry, index, talent, video }) => ({
    rank: index + 1,
    video,
    talent,
    viewsPerDay: entry.viewsPerDay,
    spark: entry.spark,
  }));
  const comebackRows: ComebackRow[] = withObjectRefs(
    comebacks.entries,
    talentsById,
    talentLink,
  ).map(({ entry, index, talent, video }) => ({
    rank: index + 1,
    video,
    talent,
    viewsPerDay: entry.viewsPerDay,
    surgeRatio: entry.surgeRatio,
    ageDays: entry.ageDays,
    spark: entry.spark,
  }));
  // The ETA stays the honest range the nightly job computed (never an exact date).
  const crystalBallRows: CrystalBallRow[] = withObjectRefs(
    predictions.entries,
    talentsById,
    talentLink,
  ).map(({ entry, talent, video }) => ({
    video,
    talent,
    targetMilestone: entry.targetMilestone,
    progress: entry.progress,
    viewsPerDay: entry.viewsPerDay,
    etaDaysSoonest: entry.etaDaysSoonest,
    etaDaysLatest: entry.etaDaysLatest,
  }));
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

  return (
    <>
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
          {/* The precomputed `activity_heatmap` snapshot (UI_SPEC §3.4) — a single JSONB
              row, no whole-dataset derivation. An absent snapshot renders the heatmap's own
              empty grid rather than re-deriving from `streams`: this page no longer reads
              the raw table at all (#190). */}
          <ActivityHeatmap
            heatmap={
              snapshots.activityHeatmap
                ? activityHeatmapFromSnapshot(snapshots.activityHeatmap)
                : buildActivityHeatmap([])
            }
          />
          {heatmapAsOf && (
            <p className="mt-3 text-xs text-white/40" data-testid="heatmap-as-of">
              {heatmapAsOf}
            </p>
          )}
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
          <BranchMatrix matrixByYear={branchMatrix.matrixByYear ?? emptyBranchMatrixByYear()} />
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
          <AirtimeLeaderboard
            entries={airtimeLeaderboardFromTotals(talents, airtime.entries)}
            lang={locale}
          />
        </DashboardCard>
      </section>
    </>
  );
}

import type { Metadata } from 'next';

import { ActivityHeatmap } from '@/components/ActivityHeatmap/ActivityHeatmap';
import { AirtimeLeaderboard } from '@/components/AirtimeLeaderboard/AirtimeLeaderboard';
import { BranchMatrix } from '@/components/BranchMatrix/BranchMatrix';
import { CelebrationCalendar } from '@/components/CelebrationCalendar/CelebrationCalendar';
import { GameCategoryTrends } from '@/components/GameCategoryTrends/GameCategoryTrends';
import { InfoTooltip } from '@/components/InfoTooltip/InfoTooltip';
import { getDataset } from '@/db/queries';
import { buildBranchMatrixByYear } from '@/domain/branch-matrix';
import { buildCategoryTrends } from '@/domain/category-trends';
import { buildActivityHeatmap } from '@/domain/heatmap';
import { buildAirtimeLeaderboard } from '@/domain/leaderboard';
import { DEFAULT_LOCALE, isLocale, localeAlternates } from '@/i18n/config';
import { getDictionary } from '@/i18n/get-dictionary';
import { localizeTalentNames } from '@/i18n/talent-name';

interface PageParams {
  params: Promise<{ lang: string }>;
}

export async function generateMetadata({ params }: PageParams): Promise<Metadata> {
  const { lang } = await params;
  const locale = isLocale(lang) ? lang : DEFAULT_LOCALE;
  const dict = await getDictionary(locale);
  return {
    title: dict.meta.analyticsTitle,
    description: dict.meta.analyticsDescription,
    alternates: localeAlternates(locale, '/analytics'),
  };
}

const cardClass = 'rounded-2xl border border-white/10 bg-white/[0.03] p-4 sm:p-6 lg:p-8';
const headingClass = 'mb-1 text-xl font-semibold';
const subClass = 'mb-6 text-sm text-white/50';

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
  const { talents: roster, streams } = await getDataset();
  // Resolve display names for the active locale here, per request and outside the
  // cached read, so the localized name flows through the leaderboard and the
  // celebration calendar without touching the pure builders or client components.
  const talents = localizeTalentNames(roster, locale);
  const heatmap = buildActivityHeatmap(streams);
  const trendsByGranularity = {
    week: buildCategoryTrends(streams, 'week'),
    month: buildCategoryTrends(streams, 'month'),
    year: buildCategoryTrends(streams, 'year'),
  };
  const matrixByYear = buildBranchMatrixByYear(talents, streams);
  const leaderboard = buildAirtimeLeaderboard(talents, streams);

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-10 bg-[#0b0b14] px-4 py-8 text-white sm:gap-12 sm:px-6 sm:py-12">
      <header className="space-y-3">
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{t.title}</h1>
        <p className="max-w-2xl text-white/60">{t.intro}</p>
      </header>

      <section className="grid gap-6 sm:gap-8 lg:grid-cols-2" aria-label="Analytics dashboards">
        <article className={`${cardClass} lg:col-span-2`}>
          <div className="flex items-center gap-2">
            <h2 className={headingClass}>{t.liveClock.heading}</h2>
            <InfoTooltip label={t.liveClock.tooltipLabel}>
              <p className="mb-2 text-sm font-semibold text-white">{t.liveClock.tooltipTitle}</p>
              <ul className="space-y-1.5">
                <li>{t.liveClock.bullet1}</li>
                <li>{t.liveClock.bullet2}</li>
                <li>{t.liveClock.bullet3}</li>
              </ul>
            </InfoTooltip>
          </div>
          <p className={subClass}>{t.liveClock.sub}</p>
          <ActivityHeatmap heatmap={heatmap} />
        </article>

        <article className={`${cardClass} lg:col-span-2`}>
          <div className="flex items-center gap-2">
            <h2 className={headingClass}>{t.categoryTrends.heading}</h2>
            <InfoTooltip label={t.categoryTrends.tooltipLabel}>
              <p className="mb-2 text-sm font-semibold text-white">
                {t.categoryTrends.tooltipTitle}
              </p>
              <ul className="space-y-1.5">
                <li>{t.categoryTrends.bullet1}</li>
                <li>{t.categoryTrends.bullet2}</li>
                <li>{t.categoryTrends.bullet3}</li>
              </ul>
            </InfoTooltip>
          </div>
          <p className={subClass}>{t.categoryTrends.sub}</p>
          <GameCategoryTrends trendsByGranularity={trendsByGranularity} />
        </article>

        <article className={cardClass}>
          <div className="flex items-center gap-2">
            <h2 className={headingClass}>{t.crossBranch.heading}</h2>
            <InfoTooltip label={t.crossBranch.tooltipLabel}>
              <p className="mb-2 text-sm font-semibold text-white">{t.crossBranch.tooltipTitle}</p>
              <ul className="space-y-1.5">
                <li>{t.crossBranch.bullet1}</li>
                <li>{t.crossBranch.bullet2}</li>
                <li>{t.crossBranch.bullet3}</li>
              </ul>
            </InfoTooltip>
          </div>
          <p className={subClass}>{t.crossBranch.sub}</p>
          <BranchMatrix matrixByYear={matrixByYear} />
        </article>

        <article className={cardClass}>
          <h2 className={headingClass}>{t.celebrations.heading}</h2>
          <p className={subClass}>{t.celebrations.sub}</p>
          <CelebrationCalendar
            talents={talents}
            labels={dict.celebrationCalendar}
            locale={locale}
          />
        </article>

        <article className={`${cardClass} lg:col-span-2`}>
          <h2 className={headingClass}>{t.leaderboard.heading}</h2>
          <p className={subClass}>{t.leaderboard.sub}</p>
          <AirtimeLeaderboard entries={leaderboard} />
        </article>
      </section>
    </main>
  );
}

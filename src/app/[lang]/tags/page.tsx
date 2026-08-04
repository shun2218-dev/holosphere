import type { Metadata } from 'next';
import { Suspense } from 'react';

import { EngagementByTag } from '@/components/EngagementByTag/EngagementByTag';
import { GameCategoryTrends } from '@/components/GameCategoryTrends/GameCategoryTrends';
import { Breadcrumb } from '@/components/ui/Breadcrumb/Breadcrumb';
import { DashboardCard } from '@/components/ui/DashboardCard';
import { PageContainer } from '@/components/ui/PageContainer';
import { PageHeader } from '@/components/ui/PageHeader';
import { getAnalyticsSnapshots, getStreams } from '@/db/queries';
import { buildEngagementBars } from '@/domain/analytics';
import { buildCategoryTrends } from '@/domain/tag/category-trends';
import { talentsHref } from '@/domain/talent/talent-url';
import { DEFAULT_LOCALE, isLocale, localeAlternates } from '@/i18n/config';
import { getDictionary } from '@/i18n/get-dictionary';

interface PageProps {
  params: Promise<{ lang: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { lang } = await params;
  const locale = isLocale(lang) ? lang : DEFAULT_LOCALE;
  const dict = await getDictionary(locale);
  return {
    title: dict.tags.title,
    description: dict.tags.intro,
    alternates: localeAlternates(locale, '/tags'),
  };
}

/** Placeholder for a board whose data streams in behind `<Suspense>`. */
function CardSkeleton() {
  return (
    <div
      aria-busy="true"
      className="h-64 animate-pulse rounded-xl bg-white/[0.03] motion-reduce:animate-none"
    />
  );
}

/** The category trends read the whole `streams` slice, so they stream rather than block. */
async function CategoryTrendsContent() {
  const streams = await getStreams();
  return (
    <GameCategoryTrends
      trendsByGranularity={{
        week: buildCategoryTrends(streams, 'week'),
        month: buildCategoryTrends(streams, 'month'),
        year: buildCategoryTrends(streams, 'year'),
      }}
    />
  );
}

/**
 * `/tags` — the tag overview: what the roster streams and how audiences respond
 * to it, aggregated by tag rather than by talent.
 *
 * These two boards used to live on `/analytics`, a page named for a purpose
 * rather than an object, where they sat among six views of the *talent roster*.
 * They are not views of talents — their axis is the tag — so they get the
 * surface their own object owns (`docs/OOUI_MODEL.md` §3.5), and each bar links
 * onward to that tag's own view.
 *
 * Reads the same cached slices as before: one snapshot row for engagement, and
 * the shared `getStreams()` for trends (deferred behind `<Suspense>`).
 */
export default async function TagsPage({ params }: PageProps) {
  const { lang } = await params;
  const locale = isLocale(lang) ? lang : DEFAULT_LOCALE;
  const dict = await getDictionary(locale);
  const t = dict.analytics;

  const snapshots = await getAnalyticsSnapshots();
  const engagement = buildEngagementBars(snapshots.tagEngagement);

  return (
    <PageContainer gap="md">
      <Breadcrumb
        href={talentsHref(locale)}
        label={dict.tags.backToTalents}
        testId="back-to-talents"
      />
      <PageHeader title={dict.tags.title} intro={dict.tags.intro} />

      <section className="flex flex-col gap-6 sm:gap-8" aria-label={dict.tags.title}>
        <DashboardCard
          heading={t.engagement.heading}
          sub={t.engagement.sub}
          data-testid="tags-engagement"
        >
          <EngagementByTag
            layout={engagement}
            computedAt={snapshots.computedAt}
            labels={dict.engagementByTag}
            locale={locale}
          />
        </DashboardCard>

        <DashboardCard
          heading={t.categoryTrends.heading}
          sub={t.categoryTrends.sub}
          data-testid="tags-category-trends"
        >
          <Suspense fallback={<CardSkeleton />}>
            <CategoryTrendsContent />
          </Suspense>
        </DashboardCard>
      </section>
    </PageContainer>
  );
}

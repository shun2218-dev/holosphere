import type { Metadata } from 'next';

import { GradientBackdrop } from '@/components/Backdrop/GradientBackdrop';
import { EngagementByTag } from '@/components/EngagementByTag/EngagementByTag';
import { GameCategoryTrends } from '@/components/GameCategoryTrends/GameCategoryTrends';
import { TALENT_NAME_TAGS } from '@/data/talent-name-tags';
import { getAnalyticsSnapshots, getCategoryTrends } from '@/db/queries';
import { topEngagementTags } from '@/domain/analytics';
import { emptyCategoryTrends, groupCategoryTrends } from '@/domain/tag/category-trends';
import { DEFAULT_LOCALE, isLocale } from '@/i18n/config';
import { getDictionary } from '@/i18n/get-dictionary';
import { JsonLd } from '@/seo/JsonLd';
import { buildBreadcrumbJsonLd } from '@/seo/json-ld';
import { pageMetadata } from '@/seo/page-metadata';
import { getSiteUrl, SITE_NAME } from '@/site';
import { cn } from '@/utils/cn';
import { displayTitleClass } from '@/utils/display-title';
import { formatPeriod } from '@/utils/format';
import { fillTemplate } from '@/utils/template';

interface PageProps {
  params: Promise<{ lang: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { lang } = await params;
  const locale = isLocale(lang) ? lang : DEFAULT_LOCALE;
  const dict = await getDictionary(locale);
  return pageMetadata({
    locale,
    path: '/tags',
    title: dict.tags.title,
    description: dict.tags.metaDescription,
    defaultImageAlt: dict.meta.rootTitle,
  });
}

/**
 * `/tags` — the tag overview: what the roster streams and how audiences respond
 * to it, aggregated by tag rather than by talent.
 *
 * These two boards used to live on `/analytics`, a page named for a purpose
 * rather than an object, where they sat among six views of the *talent roster*.
 * They are not views of talents — their axis is the tag — so they get the
 * surface their own object owns (`docs/OOUI_MODEL.md` §3.5), and each tag links
 * to its own view. The order is of tags, never of talents, so tags that are talents'
 * names are left out (`src/data/talent-name-tags.ts`).
 *
 * The chart uses five groups. They are put together here, so the stored snapshot
 * stays as it is and the browser gets only what it draws.
 *
 * Both boards now read a **single precomputed snapshot row** each. The trends used to
 * call `getStreams()` and run three O(streams) aggregations per request, which a cold
 * serverless instance paid in full every time (`use cache` does not survive between
 * invocations); the nightly job builds them instead (#190).
 */
export default async function TagsPage({ params }: PageProps) {
  const { lang } = await params;
  const locale = isLocale(lang) ? lang : DEFAULT_LOCALE;
  const dict = await getDictionary(locale);
  const t = dict.categoryTrends;

  const [snapshots, { trends }] = await Promise.all([getAnalyticsSnapshots(), getCategoryTrends()]);
  // Absent snapshot (a fresh DB, or the nightly job has not run yet) → empty trend sets,
  // so the chart shows its empty state rather than re-deriving from the whole table
  // behind the reader's back.
  const trendsByGranularity = {
    week: groupCategoryTrends(trends?.week ?? emptyCategoryTrends('week')),
    month: groupCategoryTrends(trends?.month ?? emptyCategoryTrends('month')),
    year: groupCategoryTrends(trends?.year ?? emptyCategoryTrends('year')),
  };
  const months = trendsByGranularity.month.buckets;
  const monthOf = (bucket: (typeof months)[number]) => formatPeriod(bucket.start, 'month', locale);
  const [firstMonth] = months;
  const lastMonth = months.at(-1);

  return (
    <main className="mx-auto w-full max-w-[1280px] flex-1 px-5 pt-5 pb-12 text-ink md:px-10 md:pt-9 md:pb-16">
      <JsonLd
        data={buildBreadcrumbJsonLd(getSiteUrl(), [
          { name: SITE_NAME, path: `/${locale}` },
          { name: dict.tags.title, path: `/${locale}/tags` },
        ])}
      />
      <GradientBackdrop />
      <h1 className={cn('font-light', displayTitleClass(dict.tags.title, 'tag'))}>
        {dict.tags.title}
      </h1>
      <p className="mt-3 text-[17px]">{dict.tags.intro}</p>

      <div className="mt-9 md:mt-14">
        <EngagementByTag
          {...topEngagementTags(snapshots.tagEngagement, TALENT_NAME_TAGS)}
          computedAt={snapshots.computedAt}
          labels={dict.engagementByTag}
          locale={locale}
        />
      </div>

      <section
        aria-labelledby="category-trends"
        className="mt-12 border-line border-t pt-9 md:mt-[72px] md:pt-14"
        data-testid="tags-category-trends"
      >
        <h2 id="category-trends" className="font-light text-2xl leading-normal tracking-[-0.02em]">
          {t.heading}
        </h2>
        <p className="mt-1 mb-5 text-[13px] text-muted">
          {firstMonth && lastMonth
            ? fillTemplate(t.sub, { from: monthOf(firstMonth), to: monthOf(lastMonth) })
            : t.subEmpty}
        </p>
        <GameCategoryTrends
          trendsByGranularity={trendsByGranularity}
          grouped
          locale={locale}
          labels={t.chart}
        />
      </section>
    </main>
  );
}

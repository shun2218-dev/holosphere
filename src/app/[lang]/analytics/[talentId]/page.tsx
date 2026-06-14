import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';

import { CelebrationCalendar } from '@/components/CelebrationCalendar/CelebrationCalendar';
import { GameCategoryTrends } from '@/components/GameCategoryTrends/GameCategoryTrends';
import { GrowthSparkline } from '@/components/GrowthSparkline/GrowthSparkline';
import { GrowthTrendChart } from '@/components/GrowthTrendChart/GrowthTrendChart';
import { TrophyCase } from '@/components/TrophyCase/TrophyCase';
import { WordCloud } from '@/components/WordCloud/WordCloud';
import type { TalentMilestone } from '@/db/mappers';
import {
  getTalentGrowth,
  getTalentMilestones,
  getTalentPageData,
  getTalentTerms,
} from '@/db/queries';
import { CATEGORY_COLORS, CATEGORY_LABELS } from '@/domain/category-trends';
import { BRANCH_LABELS } from '@/domain/types';
import { buildWordCloudLayout } from '@/domain/word-cloud';
import { DEFAULT_LOCALE, isLocale, type Locale, localeAlternates } from '@/i18n/config';
import { getDictionary } from '@/i18n/get-dictionary';

interface PageParams {
  params: Promise<{ lang: string; talentId: string }>;
  /** `?m=<kind>` selects which milestone's OG image the share card unfurls. */
  searchParams: Promise<{ m?: string }>;
}

/** Replace `{token}` placeholders in a dictionary string. */
function fill(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, key) => String(vars[key] ?? ''));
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

  const title = `${talent.name} — ${dict.meta.talentTitleSuffix}`;
  const description = fill(dict.meta.talentDescription, { name: talent.name });

  return {
    title,
    description,
    alternates: localeAlternates(locale, `/analytics/${talentId}`),
    openGraph: {
      title,
      description,
      type: 'website',
      images: ogImage ? [{ url: ogImage, width: 1200, height: 630, alt: title }] : undefined,
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: ogImage ? [ogImage] : undefined,
    },
  };
}

function formatMinutes(min: number): string {
  if (min < 60) return `${min}m`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

const cardClass = 'rounded-2xl border border-white/10 bg-white/[0.03] p-6';
const labelClass = 'text-xs uppercase tracking-wide text-white/50';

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
        <main
          aria-busy="true"
          className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-8 bg-[#0b0b14] px-6 py-12 text-white"
        >
          <div className="h-5 w-40 animate-pulse rounded bg-white/10" />
          <div className="h-10 w-72 animate-pulse rounded bg-white/10" />
          <div className="h-64 animate-pulse rounded-2xl bg-white/[0.04]" />
        </main>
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

  // Scoped, cached, per-talent reads run in parallel: the derived profile +
  // prebuilt trends, the celebratory milestones (Trophy Case), and the top title
  // terms (Word Cloud). Each is its own `use cache` entry tagged with this talent,
  // and every component receives pre-aggregated, serializable props — never raw
  // stream rows.
  const [data, milestones, terms, growth] = await Promise.all([
    getTalentPageData(talentId, locale),
    getTalentMilestones(talentId),
    getTalentTerms(talentId),
    getTalentGrowth(talentId),
  ]);
  if (!data) notFound();
  const { profile, hostedTrends } = data;
  const talent = profile.talent;

  // Word-cloud geometry is pure and deterministic — built on the server so no
  // layout math (or raw terms) crosses into the client.
  const wordCloud = buildWordCloudLayout(terms);

  const categoryTotal = profile.categories.reduce((sum, c) => sum + c.count, 0);

  const stats: { label: string; value: string }[] = [
    { label: t.statHostedStreams, value: `${profile.hostedStreamCount}` },
    { label: t.statTotalAirtime, value: formatMinutes(profile.hostedMinutes) },
    { label: t.statAvgPerStream, value: formatMinutes(profile.avgMinutes) },
    { label: t.statAppearances, value: `${profile.appearanceCount}` },
  ];

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-8 bg-[#0b0b14] px-6 py-12 text-white">
      <nav aria-label="Breadcrumb">
        <Link
          href={`/${locale}/analytics`}
          data-testid="back-to-analytics"
          className="inline-flex items-center gap-1 text-sm text-white/60 transition hover:text-white"
        >
          <span aria-hidden="true">←</span> {t.backToAnalytics}
        </Link>
      </nav>

      <header className="flex flex-wrap items-center gap-4">
        <span
          aria-hidden="true"
          className="h-12 w-12 shrink-0 rounded-full ring-2 ring-white/20"
          style={{ backgroundColor: talent.color }}
        />
        <div className="space-y-1">
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{talent.name}</h1>
          <p className="flex flex-wrap items-center gap-2 text-sm text-white/60">
            <span className="rounded-full bg-white/10 px-2 py-0.5 text-xs font-medium text-white/80">
              {BRANCH_LABELS[profile.branch]}
            </span>
            <span>{talent.generation}</span>
            <span aria-hidden="true">·</span>
            <span>{fill(t.debuted, { date: talent.debutDate })}</span>
          </p>
        </div>
      </header>

      <section className="grid grid-cols-2 gap-4 sm:grid-cols-4" aria-label="Key stats">
        {stats.map((stat) => (
          <div key={stat.label} className={cardClass} data-testid={`stat-${stat.label}`}>
            <p className={labelClass}>{stat.label}</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums">{stat.value}</p>
          </div>
        ))}
      </section>

      {profile.hostedStreamCount === 0 ? (
        <p className="rounded-2xl border border-white/10 bg-white/[0.03] p-6 text-sm text-white/60">
          {fill(t.noHostedStreams, { name: talent.name })}
        </p>
      ) : (
        <div className="grid gap-8 lg:grid-cols-2">
          <article className={`${cardClass} lg:col-span-2`}>
            <h2 className="mb-1 text-xl font-semibold">{t.trophyCaseHeading}</h2>
            <p className="mb-4 text-sm text-white/50">
              {fill(t.trophyCaseSub, { name: talent.name })}
            </p>
            <TrophyCase
              milestones={milestones}
              labels={dict.trophyCase}
              locale={locale}
              talentName={talent.name}
            />
          </article>

          <article className={cardClass}>
            <h2 className="mb-1 text-xl font-semibold">{t.contentMixHeading}</h2>
            <p className="mb-4 text-sm text-white/50">
              {fill(t.contentMixSub, { name: talent.name })}
            </p>
            <div
              className="flex h-3 w-full overflow-hidden rounded-full bg-white/5"
              role="img"
              aria-label={`Content mix: ${profile.categories
                .map((c) => `${CATEGORY_LABELS[c.category]} ${c.count}`)
                .join(', ')}`}
            >
              {profile.categories.map((c) => (
                <div
                  key={c.category}
                  style={{
                    width: `${categoryTotal === 0 ? 0 : (c.count / categoryTotal) * 100}%`,
                    backgroundColor: CATEGORY_COLORS[c.category],
                  }}
                />
              ))}
            </div>
            <ul className="mt-4 flex flex-col gap-2">
              {profile.categories.map((c) => (
                <li key={c.category} className="flex items-center gap-2 text-sm">
                  <span
                    aria-hidden="true"
                    className="h-2.5 w-2.5 shrink-0 rounded-sm"
                    style={{ backgroundColor: CATEGORY_COLORS[c.category] }}
                  />
                  <span className="flex-1 text-white/80">{CATEGORY_LABELS[c.category]}</span>
                  <span className="tabular-nums text-white/50">
                    {c.count} · {formatMinutes(c.minutes)}
                  </span>
                </li>
              ))}
            </ul>
          </article>

          <article className={cardClass}>
            <h2 className="mb-1 text-xl font-semibold">{t.topGamesHeading}</h2>
            <p className="mb-4 text-sm text-white/50">{t.topGamesSub}</p>
            {profile.topGames.length === 0 ? (
              <p className="py-6 text-center text-sm text-white/50">{t.topGamesEmpty}</p>
            ) : (
              <ul className="flex flex-wrap gap-2">
                {profile.topGames.map((g) => (
                  <li
                    key={g.tag}
                    className="flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-sm text-white/80"
                  >
                    <span>{g.tag}</span>
                    <span className="tabular-nums text-white/50">×{g.count}</span>
                  </li>
                ))}
              </ul>
            )}
          </article>

          <article className={`${cardClass} lg:col-span-2`}>
            <h2 className="mb-1 text-xl font-semibold">{t.wordCloudHeading}</h2>
            <p className="mb-4 text-sm text-white/50">
              {fill(t.wordCloudSub, { name: talent.name })}
            </p>
            <WordCloud layout={wordCloud} labels={dict.wordCloud} />
          </article>

          <article className={`${cardClass} lg:col-span-2`}>
            <h2 className="mb-1 text-xl font-semibold">{t.activityHeading}</h2>
            <p className="mb-4 text-sm text-white/50">
              {fill(t.activitySub, { name: talent.name })}
            </p>
            <GameCategoryTrends trendsByGranularity={hostedTrends} />
          </article>

          {/* Growth & trends — the same scoped `getTalentGrowth` series, rendered two
              ways by viewport. Below `lg`: the lightweight pure-SVG sparkline (§3.3),
              zero chart JS for Persona A's phone. At `lg`+: the rich Recharts chart
              (§3.6), whose loader `matchMedia`-gates the chunk so it's never fetched
              on mobile (the load-bearing half of the bundle guardrail). */}
          <article className={`${cardClass} lg:col-span-2`}>
            <h2 className="mb-1 text-xl font-semibold">{t.growthHeading}</h2>
            <p className="mb-4 text-sm text-white/50">{fill(t.growthSub, { name: talent.name })}</p>
            <div className="lg:hidden">
              <GrowthSparkline series={growth} labels={dict.growthChart} locale={locale} />
            </div>
            <div className="hidden lg:block">
              <GrowthTrendChart series={growth} labels={dict.growthChart} locale={locale} />
            </div>
          </article>

          <article className={cardClass}>
            <h2 className="mb-1 text-xl font-semibold">{t.collaboratorsHeading}</h2>
            <p className="mb-4 text-sm text-white/50">
              {fill(t.collaboratorsSub, { name: talent.name })}
            </p>
            {profile.collaborators.length === 0 ? (
              <p className="py-6 text-center text-sm text-white/50">{t.collaboratorsEmpty}</p>
            ) : (
              <ul className="flex flex-col gap-1">
                {profile.collaborators.map((c) => (
                  <li key={c.talentId}>
                    <Link
                      href={`/${locale}/analytics/${c.talentId}`}
                      data-testid={`collaborator-${c.talentId}`}
                      className="flex items-center gap-3 rounded-lg px-2 py-1.5 transition hover:bg-white/5"
                    >
                      <span
                        aria-hidden="true"
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: c.color }}
                      />
                      <span className="flex-1 text-sm text-white/90">{c.name}</span>
                      <span className="text-xs tabular-nums text-white/50">
                        {c.sharedStreams} {c.sharedStreams === 1 ? t.streamOne : t.streamOther}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </article>

          <article className={cardClass}>
            <h2 className="mb-1 text-xl font-semibold">{t.celebrationsHeading}</h2>
            <p className="mb-4 text-sm text-white/50">{t.celebrationsSub}</p>
            <CelebrationCalendar
              talents={[talent]}
              horizonDays={366}
              labels={dict.celebrationCalendar}
              locale={locale}
            />
          </article>
        </div>
      )}
    </main>
  );
}

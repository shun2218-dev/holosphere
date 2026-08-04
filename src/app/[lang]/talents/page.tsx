import type { Metadata } from 'next';
import { Suspense } from 'react';

import { TalentCard } from '@/components/TalentCard/TalentCard';
import { TalentDirectoryFilters } from '@/components/TalentDirectoryFilters/TalentDirectoryFilters';
import { PageContainer } from '@/components/ui/PageContainer';
import { PageHeader } from '@/components/ui/PageHeader';
import { getTalents } from '@/db/queries';
import { musicTalentPath } from '@/domain/music-url';
import {
  branchCounts,
  branchOf,
  filterTalents,
  groupTalentsByBranch,
} from '@/domain/talent/talent-directory';
import { parseTalentSearchParams, talentPath } from '@/domain/talent/talent-url';
import { BRANCH_LABELS } from '@/domain/types';
import { DEFAULT_LOCALE, isLocale, type Locale, localeAlternates } from '@/i18n/config';
import { getDictionary } from '@/i18n/get-dictionary';
import { localizedTalentName } from '@/i18n/talent-name';
import type { Dictionary } from '@/i18n/types';
import { fillTemplate } from '@/utils/template';

interface PageProps {
  params: Promise<{ lang: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { lang } = await params;
  const locale = isLocale(lang) ? lang : DEFAULT_LOCALE;
  const dict = await getDictionary(locale);
  // Bare segment title — the layout template brands it (`Talents — HoloSphere`);
  // OG/Twitter inherit the layout's brand block + root card (see analytics/page).
  return {
    title: dict.meta.talentsTitle,
    description: dict.meta.talentsDescription,
    alternates: localeAlternates(locale, '/talents'),
  };
}

/**
 * `/talents` — the roster directory (epic #222, issue #224), the entry point the
 * Talents section was missing: before this, a talent's detail page was only
 * reachable by drilling in from a dashboard board.
 *
 * A pure Server Component with **zero client JS**: the search is a `GET` form
 * and the branch chips are `<Link>`s, so `?q=`/`?branch=` in the URL is the only
 * view state (shareable, back-button-correct). Data is the single cached
 * `getTalents()` read the rest of the app already shares — no new query, no
 * request-path fetching.
 *
 * Rendering: the header/shell prerenders statically; only {@link TalentDirectory}
 * — the part that reads `searchParams` — is request-bound, so it sits under
 * `<Suspense>` (Cache Components' blocking-route rule), exactly like `/music`.
 *
 * **No-shaming:** talents are grouped by branch and ordered by generation and
 * debut date. Nothing here is sorted by a metric, and the cards carry none.
 */
export default async function TalentsDirectoryPage({ params, searchParams }: PageProps) {
  const { lang } = await params;
  const locale = isLocale(lang) ? lang : DEFAULT_LOCALE;
  const dict = await getDictionary(locale);

  return (
    <PageContainer gap="md">
      <PageHeader title={dict.talents.heading} intro={dict.talents.intro} />
      <Suspense
        fallback={
          <div className="flex flex-col gap-6" aria-busy="true">
            <div className="h-10 w-full max-w-xl animate-pulse rounded-full bg-white/5 motion-reduce:animate-none" />
            <div className="h-8 animate-pulse rounded-full bg-white/[0.04] motion-reduce:animate-none" />
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map((id) => (
                <div
                  key={id}
                  className="h-32 animate-pulse rounded-2xl border border-white/10 bg-white/[0.03] motion-reduce:animate-none"
                />
              ))}
            </div>
          </div>
        }
      >
        <TalentDirectory locale={locale} dict={dict} searchParams={searchParams} />
      </Suspense>
    </PageContainer>
  );
}

async function TalentDirectory({
  locale,
  dict,
  searchParams,
}: {
  locale: Locale;
  dict: Dictionary;
  searchParams: PageProps['searchParams'];
}) {
  const t = dict.talents;
  const filter = parseTalentSearchParams(await searchParams);

  // Names are resolved per talent (not via `localizeTalentNames`) because the
  // search must match the Japanese name in either locale — see `matchesTalentQuery`.
  const roster = await getTalents();
  const matches = filterTalents(roster, filter);
  const groups = groupTalentsByBranch(matches);
  const counts = branchCounts(roster, filter);

  return (
    <div className="flex flex-col gap-6">
      <TalentDirectoryFilters
        lang={locale}
        filter={filter}
        counts={counts}
        labels={t.filters}
        locale={locale}
      />

      <p className="text-sm text-white/50" data-testid="talent-directory-count">
        {fillTemplate(t.countLine, {
          count: new Intl.NumberFormat(locale).format(matches.length),
          total: new Intl.NumberFormat(locale).format(roster.length),
        })}
      </p>

      {groups.length === 0 ? (
        <p
          className="rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-10 text-center text-sm text-white/60"
          data-testid="talent-directory-empty"
        >
          {t.empty}
        </p>
      ) : (
        groups.map((group) => (
          <section key={group.branch} aria-labelledby={`branch-${group.branch}`}>
            <h2
              id={`branch-${group.branch}`}
              className="mb-3 font-semibold text-sm text-white/70 uppercase tracking-wide"
            >
              {BRANCH_LABELS[group.branch]}
            </h2>
            <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {group.talents.map((talent) => (
                <li key={talent.id}>
                  <TalentCard
                    talent={{
                      id: talent.id,
                      name: localizedTalentName(talent, locale),
                      generation: talent.generation,
                      branch: branchOf(talent),
                      debutDate: talent.debutDate,
                      color: talent.color,
                    }}
                    href={talentPath(locale, talent.id)}
                    musicHref={musicTalentPath(locale, talent.id)}
                    labels={t.card}
                    locale={locale}
                  />
                </li>
              ))}
            </ul>
          </section>
        ))
      )}
    </div>
  );
}

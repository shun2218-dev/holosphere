import type { Metadata } from 'next';
import { Suspense } from 'react';

import { Backdrop } from '@/components/Backdrop/Backdrop';
import { LiveKindTabs } from '@/components/LiveKindTabs/LiveKindTabs';
import {
  type FilterPerformer,
  LivePerformerFilter,
} from '@/components/LivePerformerFilter/LivePerformerFilter';
import { type LiveRowItem, LiveTimeline } from '@/components/LiveTimeline/LiveTimeline';
import { loadingPlaceholder } from '@/components/ui/loading-placeholder';
import { LIVES } from '@/data/lives';
import { ROSTER_ORDER } from '@/data/roster-order';
import { TALENT_PICTURES } from '@/data/talent-pictures';
import { getTalents } from '@/db/queries';
import {
  countByKind,
  everyoneIn,
  filterLives,
  groupByYear,
  headCount,
  type Live,
  type LivePerformer,
  splitByPhase,
} from '@/domain/live/live';
import { shortLiveDate } from '@/domain/live/live-date';
import { livePath, livesPath, parseLiveFilter } from '@/domain/live/live-url';
import { first, type RawSearchParams } from '@/domain/search-params';
import { japanToday } from '@/domain/talent/next-celebration';
import { compareByDebut } from '@/domain/talent/talent-directory';
import { DEFAULT_LOCALE, isLocale, type Locale } from '@/i18n/config';
import { getDictionary } from '@/i18n/get-dictionary';
import { localizedTalentName } from '@/i18n/talent-name';
import type { Dictionary } from '@/i18n/types';
import { JsonLd } from '@/seo/JsonLd';
import { buildBreadcrumbJsonLd, buildItemListJsonLd } from '@/seo/json-ld';
import { pageMetadata } from '@/seo/page-metadata';
import { getSiteUrl, SITE_NAME } from '@/site';

import { livePeople } from './live-people';

const PICTURES = new Map(TALENT_PICTURES.map((picture) => [picture.talentId, picture]));

interface PageProps {
  params: Promise<{ lang: string }>;
  searchParams: Promise<RawSearchParams>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { lang } = await params;
  const locale = isLocale(lang) ? lang : DEFAULT_LOCALE;
  const dict = await getDictionary(locale);
  // A filtered list isn't a page of its own: the canonical is always the whole one.
  return pageMetadata({
    locale,
    path: '/lives',
    title: dict.lives.title,
    description: dict.lives.metaDescription,
  });
}

/**
 * `/lives` — solo lives, fes., group lives and tours (#503), the collection view of the
 * Live object (`docs/OOUI_MODEL.md` §3.6): the ones still to come, then the past.
 *
 * The lives come from a list kept by hand (`src/data/lives.ts`). Only the talents'
 * names and colours are read from the database.
 *
 * **No-shaming:** the only order is the date. Nobody's lives are counted against
 * anyone else's: a count appears only for the list that is shown.
 */
export default async function LivesPage({ params, searchParams }: PageProps) {
  const { lang } = await params;
  const locale = isLocale(lang) ? lang : DEFAULT_LOCALE;
  const dict = await getDictionary(locale);
  const t = dict.lives;
  const siteUrl = getSiteUrl();

  return (
    <main className="mx-auto w-full max-w-[1280px] flex-1 px-5 pt-5 pb-12 text-ink md:px-10 md:pt-9 md:pb-[72px]">
      <JsonLd
        data={buildBreadcrumbJsonLd(siteUrl, [
          { name: SITE_NAME, path: `/${locale}` },
          { name: t.title, path: livesPath(locale) },
        ])}
      />
      <h1 className="font-light text-[34px] leading-[1.2] tracking-[-0.03em] md:text-[56px]">
        {t.title}
      </h1>
      <p className="mt-2.5 text-muted">{t.intro}</p>
      <Suspense fallback={<div className="min-h-dvh" aria-busy="true" {...loadingPlaceholder} />}>
        <FilteredLives locale={locale} dict={dict} searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

interface FilteredLivesProps {
  locale: Locale;
  dict: Dictionary;
  searchParams: Promise<RawSearchParams>;
}

async function FilteredLives({ locale, dict, searchParams }: FilteredLivesProps) {
  const t = dict.lives;
  const [sp, talents, personOf] = await Promise.all([
    searchParams,
    getTalents(),
    livePeople(locale),
  ]);
  const onStage = new Set(LIVES.flatMap(everyoneIn));
  const performers: FilterPerformer[] = talents
    .filter(({ id }) => onStage.has(id))
    .toSorted((a, b) => compareByDebut(a, b, ROSTER_ORDER))
    .map((talent) => ({
      id: talent.id,
      label: localizedTalentName(talent, locale),
      name: talent.name,
      nameJp: talent.nameJp,
      color: talent.color,
      picture: PICTURES.get(talent.id),
    }));

  const asked = parseLiveFilter(sp, LIVES);
  const selected = performers.find(({ id }) => id === asked.talentId) ?? null;
  // Someone the database doesn't have can't be shown as chosen, so they don't filter.
  const filter = { ...asked, talentId: selected?.id ?? null };
  const withPerformer = filterLives(LIVES, { ...filter, kind: null });
  // `searchParams` was read above, so this runs for each request, not at build time.
  const { upcoming, past } = splitByPhase(filterLives(LIVES, filter), japanToday(new Date()));
  const years = groupByYear(past);
  const shown = [...upcoming, ...years.flatMap(({ lives }) => lives)];

  const toRow = (live: Live): LiveRowItem => ({
    slug: live.slug,
    href: livePath(locale, live.slug),
    title: live.title,
    isFes: live.kind === 'fes',
    date: shortLiveDate(live),
    startDate: live.startDate,
    venue: live.venue?.[locale] ?? null,
    stageCount: live.stageCount,
    people: chosenFirst(everyoneIn(live), filter.talentId).map(personOf),
    headCount: headCount(live),
  });

  // Behind the page: the chosen performer, or someone in the first live.
  const behind = [filter.talentId, ...shown.slice(0, 1).flatMap(everyoneIn)]
    .map((id) => (typeof id === 'string' ? PICTURES.get(id) : undefined))
    .find((picture) => picture !== undefined);

  return (
    <>
      {shown.length > 0 ? (
        <JsonLd
          // The lives that are shown, not the whole list.
          data={buildItemListJsonLd(getSiteUrl(), {
            name: t.title,
            items: shown.map((live) => ({
              name: live.title,
              path: livePath(locale, live.slug),
            })),
          })}
        />
      ) : null}
      {behind ? <Backdrop art={[{ videoId: behind.videoId, vertical: false }]} /> : null}
      <LivePerformerFilter
        // A new choice starts again with an empty search.
        key={filter.talentId ?? 'none'}
        performers={performers}
        selected={selected}
        kind={filter.kind}
        initialQuery={first(sp.q)}
        labels={t.filter}
        locale={locale}
      />
      <LiveKindTabs
        locale={locale}
        filter={filter}
        counts={countByKind(withPerformer)}
        labels={t.kinds}
      />
      <LiveTimeline
        upcoming={upcoming.map(toRow)}
        years={years.map(({ year, lives }) => ({ year, lives: lives.map(toRow) }))}
        clearHref={livesPath(locale)}
        labels={t}
      />
    </>
  );
}

/** Whoever the list is filtered by is the first face in every row. */
function chosenFirst(
  people: readonly LivePerformer[],
  talentId: string | null,
): readonly LivePerformer[] {
  if (talentId === null || !people.includes(talentId)) return people;
  return [talentId, ...people.filter((person) => person !== talentId)];
}

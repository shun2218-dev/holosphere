import type { Metadata } from 'next';
import { Suspense } from 'react';

import { Backdrop } from '@/components/Backdrop/Backdrop';
import { LiveCalendar } from '@/components/LiveCalendar/LiveCalendar';
import { LiveKindTabs } from '@/components/LiveKindTabs/LiveKindTabs';
import {
  type FilterPerformer,
  LivePerformerFilter,
} from '@/components/LivePerformerFilter/LivePerformerFilter';
import { type LiveRowItem, LiveTimeline } from '@/components/LiveTimeline/LiveTimeline';
import { OnlyInServerHtml } from '@/components/PageLoading/OnlyInServerHtml';
import { PageSuspense } from '@/components/PageLoading/PageSuspense';
import { LIST_FILTERS, LIST_PAGE } from '@/components/ui/list-page';
import { PageHeader } from '@/components/ui/PageHeader';
import { SectionTitle } from '@/components/ui/SectionTitle';
import { ViewSwitch, ViewSwitchFallback } from '@/components/ui/ViewSwitch';
import { LIVES } from '@/data/lives';
import { ROSTER_ORDER } from '@/data/roster-order';
import { TALENT_PICTURES } from '@/data/talent-pictures';
import { getTalents } from '@/db/queries';
import {
  countByKind,
  everyoneIn,
  filterLives,
  headCount,
  type LivePerformer,
} from '@/domain/live/live';
import { calendarMonths, chooseYear, onTheirDays } from '@/domain/live/live-calendar';
import { shortLiveDates } from '@/domain/live/live-date';
import {
  LIVE_VIEWS,
  type LiveListChoice,
  livePath,
  livesPath,
  parseLiveChoice,
} from '@/domain/live/live-url';
import { type ListedLive, listLives, wholeLive } from '@/domain/live/talent-lives';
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

import { calendarView } from './calendar-view';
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
 * `/lives` — solo lives, fes., group lives and tours (#503), the collection view of the Live
 * object (`docs/OOUI_MODEL.md` §3.6): the ones still to come, then the past, or a year of them
 * as a calendar (`?view=calendar`, #512).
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
    <main className={LIST_PAGE}>
      <JsonLd
        data={buildBreadcrumbJsonLd(siteUrl, [
          { name: SITE_NAME, path: `/${locale}` },
          { name: t.title, path: livesPath(locale) },
        ])}
      />
      <PageHeader
        title={<SectionTitle section="lives" locale={locale} label={t.title} />}
        views={
          <Suspense
            fallback={
              <OnlyInServerHtml>
                <ViewSwitchFallback views={viewItems(t)} />
              </OnlyInServerHtml>
            }
          >
            <LiveViews locale={locale} dict={dict} searchParams={searchParams} />
          </Suspense>
        }
      />
      <PageSuspense>
        <FilteredLives locale={locale} dict={dict} searchParams={searchParams} />
      </PageSuspense>
    </main>
  );
}

interface LivesViewProps {
  locale: Locale;
  dict: Dictionary;
  searchParams: Promise<RawSearchParams>;
}

const viewItems = (t: Dictionary['lives']) =>
  LIVE_VIEWS.map((id) => ({ id, label: t.views[id], icon: id }));

/**
 * What the address asks for. Someone the database doesn't have can't be shown as chosen, so
 * they don't filter.
 */
async function liveChoice(searchParams: Promise<RawSearchParams>): Promise<LiveListChoice> {
  const [sp, talents] = await Promise.all([searchParams, getTalents()]);
  const asked = parseLiveChoice(sp, LIVES);
  const isKnown = talents.some(({ id }) => id === asked.talentId);
  return { ...asked, talentId: isKnown ? asked.talentId : null };
}

/** The list or the calendar (#512). The other one keeps the filters. */
async function LiveViews({ locale, dict, searchParams }: LivesViewProps) {
  const choice = await liveChoice(searchParams);
  return (
    <ViewSwitch
      views={viewItems(dict.lives).map((item) => ({
        ...item,
        href: livesPath(locale, { ...choice, view: item.id }),
      }))}
      active={choice.view}
      label={dict.lives.views.aria}
      testId="live-view"
    />
  );
}

async function FilteredLives({ locale, dict, searchParams }: LivesViewProps) {
  const t = dict.lives;
  const [sp, choice, talents, personOf] = await Promise.all([
    searchParams,
    liveChoice(searchParams),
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

  const selected = performers.find(({ id }) => id === choice.talentId) ?? null;
  const withPerformer = filterLives(LIVES, { ...choice, kind: null });
  // `searchParams` was read above, so this runs for each request, not at build time.
  const today = japanToday(new Date());
  const matching = filterLives(LIVES, choice);
  // Both views have a tour on the chosen performer's days only.
  const { upcoming, years } = listLives(matching, choice.talentId, today);
  // Null when nothing matches: then either view says so.
  const onDays = matching.map((live) => onTheirDays(live, choice.talentId));
  const year = choice.view === 'calendar' ? chooseYear(onDays, choice.year, today) : null;
  const months = year === null ? null : calendarMonths(onDays, year);
  const shown = months
    ? [...new Set(months.flatMap(({ lives }) => lives.map(({ live }) => live)))]
    : [...upcoming, ...years.flatMap(({ lives }) => lives)].map(({ live }) => live);

  const toRow = ({ live, days, cities }: ListedLive): LiveRowItem => ({
    slug: live.slug,
    href: livePath(locale, live.slug),
    title: live.title,
    isFes: live.kind === 'fes',
    date: shortLiveDates(days).join(t.nameJoin),
    startDate: days[0].startDate,
    venue: cities?.map((city) => city[locale]).join(t.nameJoin) ?? live.venue?.[locale] ?? null,
    stageCount: live.stageCount,
    people: chosenFirst(everyoneIn(live), choice.talentId).map(personOf),
    headCount: headCount(live),
  });

  // Behind the page: the chosen performer, or someone in the first live.
  const behind = [choice.talentId, ...shown.slice(0, 1).flatMap(everyoneIn)]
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
        key={choice.talentId ?? 'none'}
        performers={performers}
        selected={selected}
        choice={choice}
        initialQuery={first(sp.q)}
        labels={t.filter}
        locale={locale}
      />
      <div className={LIST_FILTERS}>
        <LiveKindTabs
          locale={locale}
          choice={choice}
          counts={countByKind(withPerformer)}
          labels={t.kinds}
        />
      </div>
      {year !== null && months ? (
        <LiveCalendar
          {...calendarView({
            year,
            months,
            matching: onDays,
            choice,
            today,
            locale,
            nameJoin: t.nameJoin,
            toRow: (live) => toRow(wholeLive(live)),
          })}
          count={shown.length}
          labels={t}
        />
      ) : (
        <LiveTimeline
          upcoming={upcoming.map(toRow)}
          years={years.map(({ year, lives }) => ({ year, lives: lives.map(toRow) }))}
          clearHref={livesPath(locale, { view: choice.view, year: choice.year })}
          labels={t}
        />
      )}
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

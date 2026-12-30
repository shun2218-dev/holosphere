import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import { Suspense } from 'react';

import { Backdrop } from '@/components/Backdrop/Backdrop';
import { type CastMember, LiveCast } from '@/components/LiveCast/LiveCast';
import { LiveHeader } from '@/components/LiveHeader/LiveHeader';
import { TodayMark } from '@/components/LiveRow/LiveRow';
import { LiveSchedule } from '@/components/LiveSchedule/LiveSchedule';
import {
  LiveSetlist,
  type LiveSetlistProps,
  type SetlistSong,
} from '@/components/LiveSetlist/LiveSetlist';
import type { LivePerson } from '@/components/LiveTimeline/LiveTimeline';
import { PageSuspense } from '@/components/PageLoading/PageSuspense';
import { TalentTheme } from '@/components/TalentTheme/TalentTheme';
import { Breadcrumb } from '@/components/ui/Breadcrumb/Breadcrumb';
import { LIVE_SETLISTS } from '@/data/live-setlists';
import { RELEASED_SHOW_NUMBERS } from '@/data/live-show-numbers';
import { LIVES } from '@/data/lives';
import {
  canChooseTalent,
  everyoneIn,
  headCount,
  type Live,
  type LivePerformer,
  type LiveSource,
  livePhase,
  type NumberedSong,
  viewSetlist,
} from '@/domain/live/live';
import { daysOf, hasShowOn } from '@/domain/live/live-calendar';
import { countDays, longLiveDate, shortLiveDate, shortWeekday } from '@/domain/live/live-date';
import { livePath, livesPath, parseSetlistChoice } from '@/domain/live/live-url';
import { MEDLEY_JOIN, medleyOf } from '@/domain/live/setlist-title';
import type { RawSearchParams } from '@/domain/search-params';
import { japanToday } from '@/domain/talent/next-celebration';
import { talentTheme } from '@/domain/talent/talent-theme';
import { DEFAULT_LOCALE, isLocale, type Locale } from '@/i18n/config';
import { getDictionary } from '@/i18n/get-dictionary';
import type { Dictionary } from '@/i18n/types';
import { JsonLd } from '@/seo/JsonLd';
import { buildBreadcrumbJsonLd } from '@/seo/json-ld';
import { pageMetadata } from '@/seo/page-metadata';
import { getSiteUrl, SITE_NAME } from '@/site';
import { fillTemplate } from '@/utils/template';
import NotFound from '../../not-found';
import { livePeople } from '../live-people';
import { songLinks } from './song-links';

interface PageProps {
  params: Promise<{ lang: string; slug: string }>;
  searchParams: Promise<RawSearchParams>;
}

const LIVES_BY_SLUG = new Map(LIVES.map((live) => [live.slug, live]));

/**
 * One live, not all of them, so the build doesn't grow with the list. The others are
 * rendered on their first request, like the talents' pages. Cache Components needs at
 * least one before the page may read `params` outside `<Suspense>` (#284).
 */
export function generateStaticParams() {
  return [{ slug: LIVES[0].slug }];
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { lang, slug } = await params;
  const locale = isLocale(lang) ? lang : DEFAULT_LOCALE;
  const t = (await getDictionary(locale)).lives.detail;
  const live = LIVES_BY_SLUG.get(slug);
  // From here, not the page: see `missing/page.tsx`.
  if (!live) notFound();
  return pageMetadata({
    locale,
    path: `/lives/${live.slug}`,
    title: live.title,
    description: fillTemplate(t.description, {
      title: live.title,
      date: longLiveDate(live, locale),
    }),
  });
}

/**
 * `/lives/[slug]` — one live, past or announced (#504, #511), the single view of the Live object
 * (`docs/OOUI_MODEL.md` §3.6): when and where it was, who was there, and what they
 * sang. A solo live is in its artist's colours. Any other starts from its cast:
 * choosing someone (`?talent=`) leaves only the songs they sang, and `?show=` only
 * one day or stage.
 *
 * What isn't confirmed is said to be unconfirmed, never left out silently.
 *
 * The slug is checked before anything streams, so an unknown one is a real 404 (#284).
 */
export default async function LivePage({ params, searchParams }: PageProps) {
  const { lang, slug } = await params;
  const live = LIVES_BY_SLUG.get(slug);
  if (!live) return <NotFound />;
  const locale = isLocale(lang) ? lang : DEFAULT_LOCALE;
  const [dict, personOf] = await Promise.all([getDictionary(locale), livePeople(locale)]);
  const t = dict.lives.detail;

  const artist = live.kind === 'solo' ? personOf(live.performers[0]) : undefined;
  const theme = artist && artist.id !== null ? talentTheme(artist.color) : null;
  const picture = everyoneIn(live)
    .map(personOf)
    .map((person) => (person.id === null ? undefined : person.picture))
    .find((found) => found !== undefined);

  return (
    <TalentTheme theme={theme}>
      <main className="mx-auto w-full max-w-[1280px] flex-1 px-5 pt-5 pb-12 text-ink md:px-10 md:pt-7 md:pb-[72px]">
        <JsonLd
          data={buildBreadcrumbJsonLd(getSiteUrl(), [
            { name: SITE_NAME, path: `/${locale}` },
            { name: dict.lives.title, path: livesPath(locale) },
            { name: live.title, path: livePath(locale, live.slug) },
          ])}
        />
        {picture ? (
          <Backdrop
            art={[{ videoId: picture.videoId, vertical: false }]}
            tone={theme ? 'faint' : 'site'}
          />
        ) : null}
        <Breadcrumb
          href={livesPath(locale)}
          label={t.back}
          navLabel={dict.nav.breadcrumb}
          testId="back-to-lives"
        />
        <LiveHeader
          title={live.title}
          date={longLiveDate(live, locale)}
          startDate={live.startDate}
          mark={
            <Suspense fallback={null}>
              <MarkOfToday live={live} label={dict.lives.today} />
            </Suspense>
          }
          venue={venueOf(live, locale, t.header)}
          artist={artist}
          // A tour's schedule says who joined in which city.
          guests={live.stops ? [] : live.guests.map(personOf)}
          siteUrl={live.siteUrl}
          labels={t.header}
        />
        {live.stops ? (
          <LiveSchedule
            stops={live.stops.map((stop) => ({
              startDate: stop.startDate,
              date: shortLiveDate(stop),
              weekday: shortWeekday(stop, locale),
              city: stop.city[locale],
              venue: stop.venue[locale],
              event: stop.event,
              guests: (stop.guests ?? []).map(personOf),
            }))}
            showCount={live.stops.reduce((sum, stop) => sum + (stop.shows ?? countDays(stop)), 0)}
            labels={t.schedule}
          />
        ) : null}
        <PageSuspense>
          <CastAndSetlist live={live} locale={locale} dict={dict} searchParams={searchParams} />
        </PageSuspense>
        <Sources live={live} locale={locale} labels={t.sources} />
      </main>
    </TalentTheme>
  );
}

/** The page is made ahead of time, so "today" waits for a request: else it could be yesterday's. */
async function MarkOfToday({ live, label }: { live: Live; label: string }) {
  await connection();
  if (!hasShowOn(daysOf(live), japanToday(new Date()))) return null;
  return <TodayMark>{label}</TodayMark>;
}

/** A tour with a schedule says only how many cities: the venues are in it. */
function venueOf(
  live: Live,
  locale: Locale,
  labels: Dictionary['lives']['detail']['header'],
): string | null {
  const cities = new Set(live.stops?.map(({ city }) => city.en));
  if (cities.size > 1) return fillTemplate(labels.cities, { count: cities.size });
  return live.venue?.[locale] ?? null;
}

interface CastAndSetlistProps {
  live: Live;
  locale: Locale;
  dict: Dictionary;
  searchParams: Promise<RawSearchParams>;
}

async function CastAndSetlist({ live, locale, dict, searchParams }: CastAndSetlistProps) {
  const t = dict.lives.detail;
  const record = LIVE_SETLISTS[live.slug];
  const setlist = record?.status === 'none' ? undefined : record;
  const [sp, personOf, hrefOfSong] = await Promise.all([
    searchParams,
    livePeople(locale),
    setlist ? songLinks(locale) : null,
  ]);
  const isSolo = live.kind === 'solo';
  const parsed = parseSetlistChoice(sp, live, setlist, RELEASED_SHOW_NUMBERS[live.slug]);
  // Someone the database doesn't have can't be shown as chosen, so they don't narrow it.
  const asked = parsed.talentId === null ? null : personOf(parsed.talentId);
  const chosen = asked !== null && asked.id !== null ? asked : null;
  const choice = {
    ...parsed,
    talentId: chosen && canChooseTalent(live, record) ? chosen.id : null,
  };
  const { talentId, showKey } = choice;

  const toCast = (performer: LivePerformer): CastMember => {
    const person = personOf(performer);
    const chooseHref =
      person.id === null
        ? undefined
        : livePath(locale, live.slug, {
            showKey,
            // Choosing the chosen one again undoes it.
            talentId: person.id === talentId ? null : person.id,
          });
    return { ...person, isGuest: live.guests.includes(performer), chooseHref };
  };
  const everyone = everyoneIn(live).map(toCast);
  const people = [
    ...everyone.filter(({ id }) => id !== null && id === talentId),
    ...everyone.filter(({ id }) => id === null || id !== talentId),
  ];

  let shown: LiveSetlistProps['setlist'] = null;
  if (setlist && hrefOfSong) {
    const view = viewSetlist(live, setlist, choice);
    const toSong = (song: NumberedSong): SetlistSong => ({
      ...titleOf(song.title, hrefOfSong),
      number: song.number,
      performers: singersOf(song, live, personOf),
      isWithoutArtist: live.kind === 'solo' && isWithoutArtist(song, live),
    });
    const tab = (label: string, key: string | null) => ({
      label,
      href: livePath(locale, live.slug, { talentId, showKey: key }),
      active: key === showKey,
    });
    shown = {
      isPartial: setlist.status === 'partial',
      shows: view.shows.map((show) => ({
        index: show.index,
        name: show.name?.[locale] ?? null,
        songs: show.songs.map(toSong),
        encore: show.encore.map(toSong),
      })),
      songCount: view.songCount,
      allCount: view.allCount,
      isCertain: view.isCertain,
      tabs:
        setlist.shows.length > 1
          ? [
              tab(t.setlist.allShows, null),
              ...setlist.shows.map(({ name, key }) => tab(name?.[locale] ?? '', key ?? null)),
            ]
          : [],
    };
  }

  return (
    <>
      {isSolo ? null : (
        <LiveCast
          people={people}
          headCount={headCount(live)}
          chosenId={talentId}
          canChoose={setlist !== undefined}
          labels={t.cast}
        />
      )}
      <LiveSetlist
        // `searchParams` was read above, so this runs for each request, not at build time.
        phase={livePhase(live, japanToday(new Date()))}
        setlist={shown}
        wasChecked={record?.status === 'none'}
        chosen={
          chosen && talentId !== null
            ? {
                person: chosen,
                clearHref: livePath(locale, live.slug, { showKey, talentId: null }),
              }
            : null
        }
        isSolo={isSolo}
        hasGuests={live.guests.length > 0}
        labels={t.setlist}
      />
    </>
  );
}

/** A song links to its page. A medley's title links each song it names instead (#505). */
function titleOf(
  title: string,
  hrefOfSong: (title: string) => string | null,
): Pick<SetlistSong, 'title' | 'href' | 'parts'> {
  const medley = medleyOf(title);
  if (!medley) return { title, href: hrefOfSong(title) };
  const songs = medley.songs.flatMap((song, index) => [
    ...(index > 0 ? [{ text: MEDLEY_JOIN, href: null }] : []),
    { text: song, href: hrefOfSong(song) },
  ]);
  return {
    title,
    href: null,
    parts: [{ text: medley.before, href: null }, ...songs, { text: medley.after, href: null }],
  };
}

/** Named singers, and none of them is the artist: a guest sang alone. */
function isWithoutArtist({ performers }: NumberedSong, live: Live): boolean {
  return (
    Array.isArray(performers) &&
    !performers.some((performer) => live.performers.includes(performer))
  );
}

function singersOf(
  { performers }: NumberedSong,
  live: Live,
  personOf: (performer: LivePerformer) => LivePerson,
): SetlistSong['performers'] {
  if (performers === undefined) return live.kind === 'solo' ? undefined : 'unknown';
  if (performers === 'all') return 'all';
  // At a solo live the row names only who joined the artist.
  const named =
    live.kind === 'solo'
      ? performers.filter((performer) => !live.performers.includes(performer))
      : performers;
  return named.length > 0 ? named.map(personOf) : undefined;
}

/** Where this came from, and when someone last checked it. */
function Sources({
  live,
  locale,
  labels,
}: {
  live: Live;
  locale: Locale;
  labels: Dictionary['lives']['detail']['sources'];
}) {
  const setlist = LIVE_SETLISTS[live.slug];
  // Pages where nobody found a setlist are kept in the data, but nothing here came from them.
  const found = setlist && setlist.status !== 'none' ? setlist.sources : [];
  const sources = new Map<string, LiveSource>(
    [...live.sources, ...found].map((one) => [one.url, one]),
  );
  const reviewed = longLiveDate({ startDate: live.reviewedOn, endDate: live.reviewedOn }, locale);
  return (
    <p className="mt-9 text-[13px] text-muted" data-testid="live-sources">
      {labels.label}
      {[...sources.values()].map(({ url, kind }) => (
        <span key={url}>
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className="relative inline-flex min-h-11 items-center underline decoration-1 underline-offset-4 hover:text-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus"
          >
            {kind === 'press'
              ? fillTemplate(labels.press, { host: new URL(url).hostname.replace(/^www\./, '') })
              : labels[kind]}
          </a>
          {labels.join}
        </span>
      ))}
      {fillTemplate(labels.reviewed, { date: reviewed })}
    </p>
  );
}

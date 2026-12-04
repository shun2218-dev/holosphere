import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { Backdrop } from '@/components/Backdrop/Backdrop';
import { SongSteps, type SongStepView } from '@/components/SongSteps/SongSteps';
import { TalentMusicEmpty } from '@/components/TalentMusicEmpty/TalentMusicEmpty';
import { TalentMusicHeader } from '@/components/TalentMusicHeader/TalentMusicHeader';
import {
  type SongGroupView,
  type SongRowView,
  TalentSongList,
  type TalentSongListProps,
} from '@/components/TalentSongList/TalentSongList';
import { TalentTheme } from '@/components/TalentTheme/TalentTheme';
import { Icon } from '@/components/ui/Icon';
import { PageContainer } from '@/components/ui/PageContainer';
import { TALENT_PICTURES } from '@/data/talent-pictures';
import {
  getLatestStreamDate,
  getMusicCatalog,
  getTalentRecentStreams,
  getTalents,
} from '@/db/queries';
import { primarySongKeyOf } from '@/domain/song/cover-counts';
import { searchSongKeys, videoIdsOfSongs } from '@/domain/song/song-search';
import { groupSongs, type SongGroup } from '@/domain/song/song-tags';
import { songHubHref } from '@/domain/song/song-url';
import { nextViewMilestone, VIEW_MILESTONES } from '@/domain/song/view-milestones';
import { STREAM_CATEGORIES } from '@/domain/tag/tags';
import {
  buildSongList,
  buildSongSteps,
  groupByYear,
  hasKindChips,
  headerArtOf,
  newestSongs,
  parseTalentMusicParams,
  ROWS_PER_LOAD,
  resolveState,
  rowsToSend,
  songCounts,
  splitMusicTabs,
  type TalentMusicState,
  talentMusicHref,
  talentMusicParams,
  visibleTabs,
} from '@/domain/talent/talent-music';
import { talentTheme } from '@/domain/talent/talent-theme';
import { musicTalentPath, talentPath, talentsHref } from '@/domain/talent/talent-url';
import type { Talent } from '@/domain/types';
import {
  buildSongTagStoplist,
  listSongs,
  type MusicVideo,
  musicKindOf,
  songDisplayKindOf,
} from '@/domain/video/music';
import { musicCatalogHref } from '@/domain/video/video-url';
import { DEFAULT_LOCALE, isLocale, type Locale } from '@/i18n/config';
import { getDictionary } from '@/i18n/get-dictionary';
import { localizedTalentName } from '@/i18n/talent-name';
import type { Dictionary } from '@/i18n/types';
import { canonicalTagForSongKey, KNOWN_SERIES } from '@/ingestion/tags';
import { talentMusicDescription } from '@/seo/descriptions';
import { JsonLd } from '@/seo/JsonLd';
import { buildBreadcrumbJsonLd } from '@/seo/json-ld';
import { pageMetadata } from '@/seo/page-metadata';
import { getSiteUrl, SITE_NAME } from '@/site';
import { formatCount } from '@/utils/format';
import { fillTemplate } from '@/utils/template';

import { SAMPLE_TALENT_ID } from '../../sample-params';

interface PageProps {
  params: Promise<{ lang: string; talentId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** Every music video this talent is on — hosted ∪ participated. The mapper
 * unions the host into `participantIds`, so one membership test covers both. */
const talentMusicOf = (videos: readonly MusicVideo[], talentId: string): MusicVideo[] =>
  videos.filter((video) => video.participantIds.includes(talentId));

/** The `/talents` pictures, for the page of someone with no songs yet. */
const PICTURES = new Map(
  TALENT_PICTURES.map(({ talentId, videoId, crop }) => [talentId, { videoId, crop }]),
);

/** How many of hololive's newest songs an empty page offers instead. */
const NEW_SONGS = 3;

// One talent per locale at build, like the talent page (see `sample-params.ts`):
// every other talent is rendered on its first request, and the `use cache`
// catalog read makes that cheap.
export function generateStaticParams() {
  return [{ talentId: SAMPLE_TALENT_ID }];
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { lang, talentId: rawId } = await params;
  const locale = isLocale(lang) ? lang : DEFAULT_LOCALE;
  const dict = await getDictionary(locale);
  const talentId = decodeURIComponent(rawId);

  const [catalog, roster] = await Promise.all([getMusicCatalog(), getTalents()]);
  const talent = roster.find((entry) => entry.id === talentId);
  if (!talent) return { title: dict.meta.talentNotFound };

  const name = localizedTalentName(talent, locale);
  return pageMetadata({
    locale,
    path: `/talents/${encodeURIComponent(talentId)}/music`,
    title: fillTemplate(dict.meta.talentMusicTitle, { name }),
    description: talentMusicDescription(
      dict.meta,
      name,
      songCounts(splitMusicTabs(talentMusicOf(catalog.videos, talentId))),
      locale,
    ),
    defaultImageAlt: dict.meta.rootTitle,
  });
}

/**
 * `/talents/[talentId]/music` (#428) — one talent's songs: one count in the
 * header, 歌のあゆみ, and the list in tabs (歌 / 踊ってみた / Shorts / 歌枠). Every
 * number on the page comes from one split of their videos (`talent-music.ts`),
 * the same songs the talent page picks from.
 *
 * A **sub-view of the talent**, not a page inside the music section: a talent
 * has one canonical URL and its other views hang beneath it
 * (`docs/OOUI_MODEL.md` §3.1). The old `/music/talents/[talentId]` address 308s
 * here, and its `?shorts=` / `?karaoke=` links open the matching tab.
 *
 * An unknown id is checked against the cached roster before anything streams,
 * so it gets a real 404 status (#284): once the response streams, the status is
 * fixed at 200. That is also why the skeleton is a `<Suspense>` fallback here,
 * not a `loading.tsx`, which would wrap the check too.
 */
export default async function TalentMusicPage({ params, searchParams }: PageProps) {
  const { talentId: rawId } = await params;
  const roster = await getTalents();
  if (!roster.some((entry) => entry.id === talentIdOf(rawId))) notFound();
  return (
    <Suspense fallback={<TalentMusicSkeleton />}>
      <TalentMusicContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}

/** The segment as a talent id; one that can't be decoded matches no talent. */
function talentIdOf(rawId: string): string | null {
  try {
    return decodeURIComponent(rawId);
  } catch {
    return null;
  }
}

/** The page's frame while it streams in. */
function TalentMusicSkeleton() {
  return (
    <PageContainer gap="md">
      <div className="flex flex-col gap-4" aria-busy="true">
        <div className="h-4 w-24 animate-pulse rounded-full bg-white/5 motion-reduce:animate-none" />
        <div className="h-12 w-72 max-w-full animate-pulse rounded-full bg-white/10 motion-reduce:animate-none" />
        <div className="h-10 w-48 animate-pulse rounded-full bg-white/5 motion-reduce:animate-none" />
        {['a', 'b', 'c', 'd'].map((id) => (
          <div
            key={id}
            className="h-24 animate-pulse rounded-xl bg-white/[0.03] motion-reduce:animate-none"
          />
        ))}
      </div>
    </PageContainer>
  );
}

/** Formatters for one locale. Dates are in Japan time, like the talent page. */
function formatters(locale: Locale) {
  const date = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(locale, { ...options, timeZone: 'Asia/Tokyo' });
  const full = date({ year: 'numeric', month: 'long', day: 'numeric' });
  const day = date({ month: 'short', day: 'numeric' });
  const year = new Intl.DateTimeFormat(locale, { year: 'numeric', timeZone: 'UTC' });
  const number = new Intl.NumberFormat(locale);
  return {
    fullDate: (iso: string) => full.format(new Date(iso)),
    day: (iso: string) => day.format(new Date(iso)),
    year: (value: number) => year.format(Date.UTC(value, 6, 1)),
    number: (value: number) => number.format(value),
  };
}

async function TalentMusicContent({ params, searchParams }: PageProps) {
  const { lang, talentId: rawId } = await params;
  const locale = isLocale(lang) ? lang : DEFAULT_LOCALE;
  const dict = await getDictionary(locale);
  const t = dict.music.talent;
  const talentId = decodeURIComponent(rawId);

  const [catalog, roster] = await Promise.all([getMusicCatalog(), getTalents()]);
  const talent = roster.find((entry) => entry.id === talentId);
  // Checked before streaming. This only matters if the roster changed in between.
  if (!talent) notFound();

  const name = localizedTalentName(talent, locale);
  const format = formatters(locale);
  const talentVideos = talentMusicOf(catalog.videos, talentId);
  const back = {
    label: fillTemplate(t.backToTalent, { name }),
    href: talentPath(locale, talentId),
  };
  const title = fillTemplate(t.title, { name });
  const breadcrumb = (
    <JsonLd
      data={buildBreadcrumbJsonLd(getSiteUrl(), [
        { name: SITE_NAME, path: `/${locale}` },
        { name: dict.meta.talentsTitle, path: talentsHref(locale) },
        { name, path: talentPath(locale, talentId) },
        { name: dict.meta.musicTitle, path: musicTalentPath(locale, talentId) },
      ])}
    />
  );
  const catalogLink = (
    <Link
      href={musicCatalogHref(locale)}
      data-testid="talent-music-catalog-link"
      className="inline-flex min-h-11 items-center gap-1.5 self-start underline underline-offset-4 hover:text-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus"
    >
      {t.footer.catalog}
      <Icon name="arrow-right" />
    </Link>
  );

  // No music videos at all (HM-empty-sp): no zeros and no tabs.
  if (talentVideos.length === 0) {
    const [importedThrough, recentVideos] = await Promise.all([
      getLatestStreamDate(),
      getTalentRecentStreams(talentId),
    ]);
    const picture = PICTURES.get(talentId) ?? null;
    // A date without a time: read it as UTC, so it never moves by a day.
    const debut = new Intl.DateTimeFormat(locale, {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      timeZone: 'UTC',
    }).format(new Date(talent.debutDate));
    const talentsById = new Map(roster.map((entry) => [entry.id, entry]));
    return (
      <TalentTheme theme={talentTheme(talent.color)}>
        <PageContainer gap="md">
          {breadcrumb}
          {picture ? (
            <Backdrop art={[{ videoId: picture.videoId, vertical: false }]} tone="faint" />
          ) : null}
          <TalentMusicHeader title={title} back={back} art={[]} portrait={picture} />
          <TalentMusicEmpty
            heading={t.empty.heading}
            body={
              importedThrough
                ? fillTemplate(t.empty.body, { debut, imported: format.day(importedThrough) })
                : fillTemplate(t.empty.bodyNoDate, { debut })
            }
            // Their page has a #recent section only when they have recent videos.
            recent={
              recentVideos.length > 0
                ? {
                    label: fillTemplate(t.empty.recent, { name }),
                    href: `${talentPath(locale, talentId)}#recent`,
                  }
                : {
                    label: fillTemplate(t.empty.profile, { name }),
                    href: talentPath(locale, talentId),
                  }
            }
            newSongs={{
              heading: t.empty.newSongs,
              sub: t.empty.newSongsSub,
              songs: newestSongs(listSongs(catalog.videos), NEW_SONGS).map((video) => ({
                id: video.id,
                title: video.title,
                kind: dict.music.card[songDisplayKindOf(video)],
                original: musicKindOf(video.tags) === 'original',
                people: fillTemplate(t.empty.people, {
                  names: peopleOf(video, talentsById, locale, t.empty.morePeople),
                  date: format.day(video.startedAt),
                }),
              })),
            }}
          />
          {catalogLink}
        </PageContainer>
      </TalentTheme>
    );
  }

  const tabs = splitMusicTabs(talentVideos);
  const counts = songCounts(tabs);
  const steps: SongStepView[] = buildSongSteps(tabs.songs).map(({ video, kinds }) => ({
    videoId: video.id,
    title: video.title,
    date: format.fullDate(video.startedAt),
    label: kinds.map((kind) => t.steps.kinds[kind]).join(t.steps.join),
    views:
      video.viewCount !== null &&
      (kinds.includes('most_viewed') || kinds.includes('latest_original'))
        ? fillTemplate(t.list.views, { count: formatCount(video.viewCount, locale) })
        : null,
    highlight: kinds.includes('most_viewed'),
  }));

  const milestones = VIEW_MILESTONES.map((value) => formatCount(value, locale)).join(
    t.footer.milestoneJoin,
  );

  return (
    <TalentTheme theme={talentTheme(talent.color)}>
      <PageContainer gap="md">
        {breadcrumb}
        <TalentMusicHeader
          title={title}
          back={back}
          count={
            counts.songs > 0 ? { value: format.number(counts.songs), unit: t.countUnit } : null
          }
          kinds={
            counts.songs > 0
              ? fillTemplate(t.kinds, {
                  originals: format.number(counts.originals),
                  covers: format.number(counts.covers),
                })
              : null
          }
          note={counts.songs > 0 ? t.note : null}
          art={headerArtOf(tabs.songs).map((video) => video.id)}
        />

        <div className="mt-6 flex flex-col gap-14 lg:mt-10">
          <SongSteps heading={t.steps.heading} steps={steps} />
          <Suspense fallback={<div className="h-96" aria-busy="true" />}>
            <TalentSongListSection
              locale={locale}
              dict={dict}
              searchParams={searchParams}
              talent={talent}
              tabs={tabs}
              allVideos={catalog.videos}
              roster={roster}
            />
          </Suspense>
          <footer className="flex flex-col gap-4 text-[13px] text-muted leading-[1.8]">
            {catalogLink}
            <div>
              {catalog.statsAsOf ? (
                <p data-testid="music-as-of">
                  {fillTemplate(t.footer.updated, { date: format.fullDate(catalog.statsAsOf) })}
                </p>
              ) : null}
              <p>{fillTemplate(t.footer.milestones, { list: milestones })}</p>
            </div>
          </footer>
        </div>
      </PageContainer>
    </TalentTheme>
  );
}

/** Who is on a video, by name: 「A・B・C」, or 「A・B・Cほか2人」. */
function peopleOf(
  video: MusicVideo,
  talentsById: ReadonlyMap<string, Talent>,
  locale: Locale,
  moreTemplate: string,
): string {
  const ids = [video.hostId, ...video.participantIds.filter((id) => id !== video.hostId)];
  const names = ids.flatMap((id) => {
    const talent = talentsById.get(id);
    return talent ? [localizedTalentName(talent, locale)] : [];
  });
  const join = locale === 'ja' ? '・' : ', ';
  const shown = names.slice(0, 3).join(join);
  return names.length > 3
    ? fillTemplate(moreTemplate, { names: shown, count: names.length - 3 })
    : shown;
}

/** The tabs and the list: the part of the page that reads the URL. */
async function TalentSongListSection({
  locale,
  dict,
  searchParams,
  talent,
  tabs,
  allVideos,
  roster,
}: {
  locale: Locale;
  dict: Dictionary;
  searchParams: PageProps['searchParams'];
  talent: Talent;
  tabs: ReturnType<typeof splitMusicTabs>;
  /** The whole catalog: a song's page counts everyone's videos of it. */
  allVideos: MusicVideo[];
  roster: Talent[];
}) {
  const t = dict.music.talent;
  const l = t.list;
  const format = formatters(locale);
  const basePath = musicTalentPath(locale, talent.id);
  const requested = parseTalentMusicParams(await searchParams);
  const state = resolveState(tabs, requested);
  const tab = state.tab ?? 'songs';
  const sort = state.sort ?? 'new';

  const stoplist = buildSongTagStoplist({
    categories: STREAM_CATEGORIES,
    roster,
    seriesTags: KNOWN_SERIES.map((series) => series.canonical),
  });
  const songGroups = groupSongs(allVideos, stoplist, canonicalTagForSongKey);
  // A search also finds this talent's videos of the songs it matches.
  const songVideoIds = videoIdsOfSongs(
    songGroups,
    searchSongKeys(state.q, songGroups, canonicalTagForSongKey),
  );
  const list = buildSongList(tabs[tab], state, roster, songVideoIds);
  const talentsById = new Map(roster.map((entry) => [entry.id, entry]));

  const rowOf = (video: MusicVideo, grouped: boolean): SongRowView => {
    const host = video.hostId === talent.id ? undefined : talentsById.get(video.hostId);
    const milestone = nextViewMilestone(video.viewCount);
    const kind = songDisplayKindOf(video);
    return {
      id: video.id,
      title: video.title,
      kind: dict.music.card[kind],
      original: kind === 'original',
      date: grouped ? format.day(video.startedAt) : format.fullDate(video.startedAt),
      host: host
        ? {
            label: fillTemplate(l.hostChannel, { name: localizedTalentName(host, locale) }),
            href: talentPath(locale, host.id),
          }
        : null,
      views:
        video.viewCount === null
          ? '—'
          : fillTemplate(l.views, { count: formatCount(video.viewCount, locale) }),
      viewsHidden: video.viewCount === null ? l.viewsHidden : null,
      milestone: milestone && {
        label: fillTemplate(l.milestone, { target: formatCount(milestone.target, locale) }),
        remaining: fillTemplate(l.remaining, { count: formatCount(milestone.remaining, locale) }),
        progress: milestone.progress,
        near: milestone.near,
      },
      hub: hubOf(video, kind === 'original', songGroups, stoplist, locale, l),
    };
  };

  // Only the first batches go to the client (a Shorts tab can have hundreds of
  // rows); a year keeps its full count even when only part of it is sent.
  const sent = rowsToSend(state);
  let budget = sent;
  const take = <T,>(items: readonly T[]): T[] => {
    const taken = items.slice(0, Math.max(0, budget));
    budget -= taken.length;
    return taken;
  };
  const groups: SongGroupView[] =
    sort === 'new'
      ? groupByYear(list.items)
          .map(({ year, items }) => ({
            key: String(year),
            heading: format.year(year),
            count: fillTemplate(l.yearCount, { count: format.number(items.length) }),
            rows: take(items).map((video) => rowOf(video, true)),
          }))
          .filter((group) => group.rows.length > 0)
      : [
          {
            key: 'all',
            heading: null,
            count: null,
            rows: take(list.items).map((v) => rowOf(v, false)),
          },
        ];
  const total = list.items.length;

  const href = (next: TalentMusicState) => talentMusicHref(basePath, next);
  const keep = { tab, sort: state.sort, q: state.q };
  const chip = (
    id: string,
    label: string,
    count: number,
    active: boolean,
    next: TalentMusicState,
  ) => ({ id, label, count: format.number(count), active, href: href(next) });
  const chips: TalentSongListProps['chips'] = [
    chip('all', l.all, list.chips.all, !state.type && !state.mode, keep),
    ...(['original', 'cover'] as const).map((type) =>
      chip(type, dict.music.card[type], list.chips.type[type], state.type === type, {
        ...keep,
        mode: state.mode,
        type: state.type === type ? undefined : type,
      }),
    ),
    ...(['solo', 'collab'] as const).map((mode, index) => ({
      ...chip(mode, l[mode], list.chips.mode[mode], state.mode === mode, {
        ...keep,
        type: state.type,
        mode: state.mode === mode ? undefined : mode,
      }),
      gapBefore: index === 0,
    })),
    // A choice with nothing to show is left out, unless it is chosen. Only the 歌
    // tab has kinds to choose: a dance cover's badge says 踊ってみた, and a Short or
    // a 歌枠 has a badge of its own, whatever their tags say.
  ].filter(
    (entry) =>
      entry.id === 'all' ||
      ((hasKindChips(tab) || entry.id === 'solo' || entry.id === 'collab') &&
        (entry.active || entry.count !== '0')),
  );

  const filtered = Boolean(state.type || state.mode || state.q);

  return (
    <TalentSongList
      key={href(state)}
      heading={l.heading}
      locale={locale}
      tabs={visibleTabs(tabs, tab).map((id) => ({
        id,
        label: l.tabs[id],
        count: format.number(tabs[id].length),
        href: href({ tab: id, sort: state.sort }),
        active: id === tab,
      }))}
      tabsLabel={l.tabsAria}
      chips={chips}
      chipsLabel={l.filtersAria}
      sort={{
        label: l.sort,
        options: (['new', 'views'] as const).map((id) => ({
          id,
          label: l.sorts[id],
          href: href({ ...state, n: undefined, sort: id }),
          active: sort === id,
        })),
      }}
      search={{
        action: basePath,
        q: state.q ?? '',
        hidden: talentMusicParams({ ...state, n: undefined, q: undefined }),
        label: l.search,
        submit: l.searchSubmit,
      }}
      columns={l.columns}
      groups={groups}
      total={total}
      initialShown={sent - ROWS_PER_LOAD}
      moreHref={total > sent ? href({ ...state, n: sent + ROWS_PER_LOAD }) : null}
      moreLabel={l.more}
      empty={{
        text: l.empty,
        clear: filtered ? { label: l.clear, href: href({ tab, sort: state.sort }) } : null,
      }}
    />
  );
}

/**
 * The link to the song's page, when it has other videos. An original leads to
 * 「この曲のページ」, never to "other covers" (#428). The count is every video of
 * the song across the catalog, this one included.
 */
function hubOf(
  video: MusicVideo,
  original: boolean,
  songGroups: ReadonlyMap<string, SongGroup>,
  stoplist: ReadonlySet<string>,
  locale: Locale,
  labels: Dictionary['music']['talent']['list'],
): SongRowView['hub'] {
  const songKey = primarySongKeyOf(video, stoplist, canonicalTagForSongKey);
  const count = songKey ? (songGroups.get(songKey)?.videos.length ?? 0) : 0;
  if (!songKey || count < 2) return null;
  return {
    label: fillTemplate(original ? labels.hubOriginal : labels.hubOther, {
      count: new Intl.NumberFormat(locale).format(count),
    }),
    href: songHubHref(locale, songKey),
  };
}

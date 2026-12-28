import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { Backdrop } from '@/components/Backdrop/Backdrop';
import { PageSuspense } from '@/components/PageLoading/PageSuspense';
import { SongSteps, type SongStepView } from '@/components/SongSteps/SongSteps';
import { TalentMusicEmpty } from '@/components/TalentMusicEmpty/TalentMusicEmpty';
import { TalentMusicHeader } from '@/components/TalentMusicHeader/TalentMusicHeader';
import {
  TalentSongList,
  type TalentSongListProps,
} from '@/components/TalentSongList/TalentSongList';
import { TalentTheme } from '@/components/TalentTheme/TalentTheme';
import { Icon } from '@/components/ui/Icon';
import { PageContainer } from '@/components/ui/PageContainer';
import { TALENT_PICTURES } from '@/data/talent-pictures';
import { getLatestStreamDate, getTalentRecentStreams, getTalents } from '@/db/queries';
import { buildTalentMusicSummary } from '@/domain/summary/talent-music-summary';
import {
  buildSongSteps,
  hasKindChips,
  headerArtOf,
  newestSongs,
  parseTalentMusicParams,
  ROWS_PER_LOAD,
  songCounts,
  type TalentMusicState,
  tabLinkState,
  talentMusicHref,
  talentMusicParams,
  visibleTabs,
} from '@/domain/talent/talent-music';
import { talentTheme } from '@/domain/talent/talent-theme';
import { musicTalentPath, talentPath, talentsHref } from '@/domain/talent/talent-url';
import { listSongs, musicKindOf, songDisplayKindOf } from '@/domain/video/music';
import { musicCatalogHref } from '@/domain/video/video-url';
import { DEFAULT_LOCALE, isLocale, type Locale } from '@/i18n/config';
import { getDictionary } from '@/i18n/get-dictionary';
import { joinSentences } from '@/i18n/sentences';
import { localizedTalentName, videoPeopleNames } from '@/i18n/talent-name';
import type { Dictionary } from '@/i18n/types';
import { talentMusicDescription } from '@/seo/descriptions';
import { JsonLd } from '@/seo/JsonLd';
import { buildBreadcrumbJsonLd } from '@/seo/json-ld';
import { pageMetadata } from '@/seo/page-metadata';
import { getSiteUrl, SITE_NAME } from '@/site';
import { formatCount } from '@/utils/format';
import { fillTemplate } from '@/utils/template';
import NotFound from '../../../not-found';
import { SAMPLE_TALENT_ID } from '../../sample-params';
import { formatters, getTalentMusicData, type TalentMusicData, talentSongView } from './song-rows';

interface PageProps {
  params: Promise<{ lang: string; talentId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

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

/** Whether the page exists. One answer per request, so the metadata and the page agree. */
const isOnRoster = cache(
  async (talentId: string): Promise<boolean> =>
    (await getTalents()).some((entry) => entry.id === talentId),
);

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { lang, talentId: rawId } = await params;
  const locale = isLocale(lang) ? lang : DEFAULT_LOCALE;
  const dict = await getDictionary(locale);
  const talentId = talentIdOf(rawId);

  // From here, not the page: see `missing/page.tsx`. Checked on the roster alone, like the
  // page, so an unknown id is a 404 whatever happens to the catalog.
  if (talentId === null || !(await isOnRoster(talentId))) notFound();
  const data = await getTalentMusicData(talentId);
  if (!data) notFound();

  const name = localizedTalentName(data.talent, locale);
  return pageMetadata({
    locale,
    path: `/talents/${encodeURIComponent(data.talent.id)}/music`,
    title: fillTemplate(dict.meta.talentMusicTitle, { name }),
    description: talentMusicDescription(
      dict.meta,
      name,
      { ...songCounts(data.tabs), others: data.videos.length - data.tabs.songs.length },
      locale,
    ),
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
 * fixed at 200. That is also why there is no `loading.tsx`, which would wrap the check
 * too. Everything but the tabs and the list is the same for every query, so a first visit
 * shows it at once; only the list, which reads the query, is under `PageSuspense` (#618).
 */
export default async function TalentMusicPage({ params, searchParams }: PageProps) {
  const { talentId: rawId } = await params;
  const talentId = talentIdOf(rawId);
  if (talentId === null || !(await isOnRoster(talentId))) return <NotFound />;
  return <TalentMusicContent params={params} searchParams={searchParams} />;
}

/** The segment as a talent id; one that can't be decoded matches no talent. */
function talentIdOf(rawId: string): string | null {
  try {
    return decodeURIComponent(rawId);
  } catch {
    return null;
  }
}

async function TalentMusicContent({ params, searchParams }: PageProps) {
  const { lang, talentId: rawId } = await params;
  const locale = isLocale(lang) ? lang : DEFAULT_LOCALE;
  const dict = await getDictionary(locale);
  const t = dict.music.talent;
  // The page checked it decodes before streaming.
  const talentId = talentIdOf(rawId) ?? '';

  const data = await getTalentMusicData(talentId);
  // Checked before streaming. This only matters if the roster changed in between.
  if (!data) notFound();
  const { catalog, roster, talent, tabs } = data;

  const name = localizedTalentName(talent, locale);
  const format = formatters(locale);
  const back = {
    label: fillTemplate(t.backToTalent, { name }),
    href: talentPath(locale, talentId),
    navLabel: dict.nav.breadcrumb,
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
  if (data.videos.length === 0) {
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
                  names: videoPeopleNames(video, talentsById, locale, t.empty.morePeople),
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
  // Without videos on their own channel, 「まだありません」 could be untrue: the channel may not
  // be counted yet, so the section is left out, as on the talent page (#529).
  const showsSteps = steps.length > 0 || (await getTalentRecentStreams(talentId)).length > 0;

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
          summary={buildTalentMusicSummary(
            name,
            tabs.songs,
            dict.summary.talentMusic,
            format.number,
            locale,
          )}
          note={counts.songs > 0 ? t.note : null}
          art={headerArtOf(tabs.songs).map((video) => video.id)}
        />

        <div className="mt-6 flex flex-col gap-14 lg:mt-10">
          {showsSteps ? (
            <SongSteps heading={t.steps.heading} steps={steps} empty={t.steps.empty} />
          ) : null}
          <PageSuspense>
            <TalentSongListSection
              locale={locale}
              dict={dict}
              searchParams={searchParams}
              data={data}
            />
          </PageSuspense>
          <footer className="flex flex-col gap-4 text-[13px] text-muted leading-[1.8]">
            {catalogLink}
            <div>
              {catalog.statsAsOf ? (
                <p data-testid="music-as-of">
                  {joinSentences(
                    locale,
                    fillTemplate(t.footer.updated, { date: format.fullDate(catalog.statsAsOf) }),
                    t.footer.gain,
                  )}
                </p>
              ) : null}
              <p>{t.footer.milestones}</p>
              <p>{t.footer.eta}</p>
            </div>
          </footer>
        </div>
      </PageContainer>
    </TalentTheme>
  );
}

/** The tabs and the list: the part of the page that reads the URL. */
async function TalentSongListSection({
  locale,
  dict,
  searchParams,
  data,
}: {
  locale: Locale;
  dict: Dictionary;
  searchParams: PageProps['searchParams'];
  data: TalentMusicData;
}) {
  const l = dict.music.talent.list;
  const format = formatters(locale);
  const { talent, tabs } = data;
  const basePath = musicTalentPath(locale, talent.id);
  const view = talentSongView(data, parseTalentMusicParams(await searchParams), locale, dict);
  const { state, tab, list } = view;
  const sort = state.sort ?? 'new';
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
  const query = new URLSearchParams(talentMusicParams(state));

  return (
    <TalentSongList
      viewKey={href(state)}
      heading={l.heading}
      locale={locale}
      tabs={visibleTabs(tabs, tab).map((id) => ({
        id,
        label: l.tabs[id],
        count: format.number(tabs[id].length),
        href: href(tabLinkState(state, id)),
        active: id === tab,
      }))}
      tabsLabel={l.tabsAria}
      chips={chips}
      chipsLabel={l.filtersAria}
      sort={{
        label: l.sort,
        // Before the nightly rollup has any gain of theirs, 「この7日で伸びた順」 would only
        // repeat the views order: not offered (an open `?sort=gain` still shows as chosen).
        options: (Object.keys(data.gains).length > 0 || sort === 'gain'
          ? (['new', 'views', 'gain'] as const)
          : (['new', 'views'] as const)
        ).map((id) => ({
          id,
          label: l.sorts[id],
          href: href({ ...state, sort: id }),
          active: sort === id,
        })),
      }}
      search={{
        action: basePath,
        q: state.q ?? '',
        hidden: talentMusicParams({ ...state, q: undefined }),
        label: l.search,
        submit: l.searchSubmit,
        clearText: l.clearText,
        result:
          total === 0
            ? l.empty
            : fillTemplate(total === 1 ? l.yearCountOne : l.yearCount, {
                count: format.number(total),
              }),
      }}
      columns={l.columns}
      gainLabels={{ window: l.gainWindow, none: l.gainNone }}
      groups={view.batch(0)}
      total={total}
      rowsHref={total > ROWS_PER_LOAD ? `${basePath}/rows?${query}` : null}
      moreLabel={l.more}
      moreFailed={l.moreFailed}
      moreRetry={l.moreRetry}
      empty={{
        text: l.empty,
        clear: filtered ? { label: l.clear, href: href({ tab, sort: state.sort }) } : null,
      }}
    />
  );
}

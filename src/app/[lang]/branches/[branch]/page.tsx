import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { connection } from 'next/server';

import { Backdrop } from '@/components/Backdrop/Backdrop';
import { BranchCelebrations } from '@/components/BranchCelebrations/BranchCelebrations';
import { BranchGroups } from '@/components/BranchGroups/BranchGroups';
import { BranchLives } from '@/components/BranchLives/BranchLives';
import { BranchPeople, type BranchPerson } from '@/components/BranchPeople/BranchPeople';
import { BranchSection } from '@/components/BranchSection/BranchSection';
import { BranchSongs } from '@/components/BranchSongs/BranchSongs';
import { BranchSwitch } from '@/components/BranchSwitch/BranchSwitch';
import { BranchToc } from '@/components/BranchToc/BranchToc';
import { BranchTotals } from '@/components/BranchTotals/BranchTotals';
import { PageSuspense } from '@/components/PageLoading/PageSuspense';
import { Breadcrumb } from '@/components/ui/Breadcrumb/Breadcrumb';
import { LIST_PAGE } from '@/components/ui/list-page';
import { PageHeader } from '@/components/ui/PageHeader';
import { SummaryText } from '@/components/ui/SummaryText';
import { formatMusicDate } from '@/components/VideoCard/VideoCard';
import { ENDED_IDS } from '@/data/ended-activities';
import { LIVES } from '@/data/lives';
import { ROSTER_ORDER } from '@/data/roster-order';
import { TALENT_PICTURES } from '@/data/talent-pictures';
import { getHostTotals, getMusicCatalog, getTalents } from '@/db/queries';
import { BRANCH_PARAM, branchPath, parseBranchParam } from '@/domain/branch/branch-param';
import { type BranchMember, buildBranchGroups, buildBranchView } from '@/domain/branch/branch-view';
import { livesPath } from '@/domain/live/live-url';
import { buildBranchLives } from '@/domain/live/talent-lives';
import { buildBranchSummary } from '@/domain/summary/branch-summary';
import {
  celebrationName,
  japanToday,
  upcomingCelebrations,
} from '@/domain/talent/next-celebration';
import { branchOf } from '@/domain/talent/talent-directory';
import { talentPath, talentsHref } from '@/domain/talent/talent-url';
import { BRANCH_LABELS, BRANCHES, type BranchId } from '@/domain/types';
import { isShorts, listBranchSongs } from '@/domain/video/music';
import { musicCatalogHref } from '@/domain/video/video-url';
import { talentRef } from '@/domain/view/refs';
import { affiliationParts } from '@/i18n/affiliation-label';
import { DEFAULT_LOCALE, isLocale, LOCALES, type Locale } from '@/i18n/config';
import { getDictionary } from '@/i18n/get-dictionary';
import { localizedTalentName, videoOwnerNames } from '@/i18n/talent-name';
import { JsonLd } from '@/seo/JsonLd';
import { buildBreadcrumbJsonLd, buildItemListJsonLd } from '@/seo/json-ld';
import { pageMetadata } from '@/seo/page-metadata';
import { getSiteUrl, SITE_NAME } from '@/site';
import { formatDuration } from '@/utils/format';
import { fillTemplate } from '@/utils/template';
import { livePeople } from '../../lives/live-people';
import { liveRow } from '../../lives/live-row';
import NotFound from '../../not-found';

const PICTURES = new Map(TALENT_PICTURES.map((picture) => [picture.talentId, picture]));

/** The owner's choice (#651). A phone shows four of the songs. */
const LIVES_SHOWN = 3;
const SONGS_SHOWN = 6;
const CELEBRATION_DAYS = 30;

interface PageProps {
  params: Promise<{ lang: string; branch: string }>;
}

/**
 * Branches are a **closed vocabulary** of three, so unlike tags every path is
 * known ahead of time and worth prerendering — one per branch per locale, 6
 * pages, which is bounded no matter how the roster grows.
 */
export function generateStaticParams() {
  return LOCALES.flatMap((lang) =>
    BRANCHES.map((branch) => ({ lang, branch: BRANCH_PARAM[branch] })),
  );
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { lang, branch: rawBranch } = await params;
  const locale = isLocale(lang) ? lang : DEFAULT_LOCALE;
  const dict = await getDictionary(locale);
  const branch = parseBranchParam(rawBranch);
  // From here, not the page: see `missing/page.tsx`.
  if (!branch) notFound();

  const label = BRANCH_LABELS[branch];
  return pageMetadata({
    locale,
    path: `/branches/${BRANCH_PARAM[branch]}`,
    title: `hololive ${label}`,
    description: fillTemplate(dict.branch.intro, { branch: label }),
  });
}

/**
 * `/branches/[branch]` — one branch (#651): its groups and who is in them, then what is
 * going on: the next lives, the newest songs, and the birthdays and anniversaries to come.
 *
 * There is deliberately **no branch collection view** (`docs/OOUI_MODEL.md` §3.4): there are
 * three, so each page links to the other two instead.
 *
 * An unknown segment is a 404, unlike the tag view's empty state: branches are
 * a closed vocabulary, so an id outside it is a wrong URL, not an unused value.
 *
 * **Who counts:** the head count and the groups are the active members, the same number as
 * the branch's tab and heading on `/talents`. People who graduated or ended their
 * activities are under their own heading, as in the last section of `/talents` (#429).
 *
 * **No-shaming:** everything is in roster order or by date, and nobody has a number.
 *
 * The id is checked before the `<Suspense>` boundary, so an unknown one gets a
 * real 404 status (#284): once the response streams, the status is fixed at 200.
 *
 * The title row and the sentence are prerendered from the cached roster. The rest waits
 * for the request, because "today" decides what is in it: a prerendered page would keep a
 * live that has ended until someone refreshed it.
 */
export default async function BranchPage({ params }: PageProps) {
  const { lang, branch: rawBranch } = await params;
  const branch = parseBranchParam(rawBranch);
  if (!branch) return <NotFound />;
  const locale = isLocale(lang) ? lang : DEFAULT_LOCALE;

  return (
    <main className={LIST_PAGE}>
      <BranchTop branch={branch} locale={locale} />
      <PageSuspense>
        <BranchContent branch={branch} locale={locale} />
      </PageSuspense>
    </main>
  );
}

interface BranchProps {
  branch: BranchId;
  locale: Locale;
}

/** The title row, the branch in a sentence, and what search engines read. */
async function BranchTop({ branch, locale }: BranchProps) {
  const [dict, roster] = await Promise.all([getDictionary(locale), getTalents()]);
  const t = dict.branch;
  const label = BRANCH_LABELS[branch];
  const number = new Intl.NumberFormat(locale);
  const { members } = buildBranchView(roster, [], branch, ROSTER_ORDER, ENDED_IDS);
  const talentsById = new Map(roster.map((talent) => [talent.id, talent]));

  // The branch in a sentence (#445): the active members and their groups.
  const summary = buildBranchSummary(
    label,
    members,
    (talentId) => talentsById.get(talentId)?.debutDate,
    (generation) => affiliationParts(generation, locale).unit,
    dict.summary.branch,
    (value) => number.format(value),
  );
  const siteUrl = getSiteUrl();

  return (
    <>
      <JsonLd
        data={buildBreadcrumbJsonLd(siteUrl, [
          { name: SITE_NAME, path: `/${locale}` },
          { name: dict.meta.talentsTitle, path: talentsHref(locale) },
          { name: `hololive ${label}`, path: branchPath(locale, branch) },
        ])}
      />
      {members.length > 0 ? (
        <JsonLd
          // Everyone active once, in roster order, so `numberOfItems` is the number in the
          // sentence (#440, #441).
          data={buildItemListJsonLd(siteUrl, {
            name: fillTemplate(t.membersAria, { branch: label }),
            items: members.map(({ talentId }) => {
              const talent = talentsById.get(talentId);
              return {
                name: talent ? localizedTalentName(talent, locale) : talentId,
                path: talentPath(locale, talentId),
              };
            }),
          })}
        />
      ) : null}
      <PageHeader
        title={`hololive ${label}`}
        views={<BranchSwitch current={branch} locale={locale} label={t.switchAria} />}
        back={
          <Breadcrumb
            href={talentsHref(locale)}
            label={t.backToTalents}
            navLabel={dict.nav.breadcrumb}
            testId="back-to-talents"
          />
        }
        intro={
          summary.length > 0 ? (
            <span data-testid="branch-summary">
              <SummaryText summary={summary} />
            </span>
          ) : (
            fillTemplate(t.intro, { branch: label })
          )
        }
      />
    </>
  );
}

async function BranchContent({ branch, locale }: BranchProps) {
  const [dict, roster, totals, catalog, livePersonOf] = await Promise.all([
    getDictionary(locale),
    getTalents(),
    getHostTotals(),
    getMusicCatalog(),
    livePeople(locale),
  ]);
  // "Today" is different on every request, so it waits for one. It is the day in Japan.
  await connection();
  const today = japanToday(new Date());

  const t = dict.branch;
  const label = BRANCH_LABELS[branch];
  const number = new Intl.NumberFormat(locale);
  const view = buildBranchView(roster, totals, branch, ROSTER_ORDER, ENDED_IDS);
  if (view.members.length + view.ended.length === 0) {
    return (
      <p className="mt-8 text-muted text-sm" data-testid="branch-empty">
        {t.empty}
      </p>
    );
  }

  const talentsById = new Map(roster.map((talent) => [talent.id, talent]));
  const nameOf = (id: string) => {
    const talent = talentsById.get(id);
    return talent ? localizedTalentName(talent, locale) : id;
  };
  const personOf = (id: string): BranchPerson => ({
    ...talentRef(id, { name: nameOf(id), color: talentsById.get(id)?.color }),
    href: talentPath(locale, id),
    picture: PICTURES.get(id),
  });
  const peopleOf = (members: readonly BranchMember[]) =>
    members.map(({ talentId }) => personOf(talentId));

  const groups = buildBranchGroups(roster, branch, ROSTER_ORDER, ENDED_IDS).map((group) => ({
    id: group.id,
    name: affiliationParts(group.id, locale).unit,
    year: group.year,
    href: talentsHref(locale, { group: group.id }),
    members: group.members.map(({ id }) => personOf(id)),
  }));

  const isInBranch = (id: string) => {
    const talent = talentsById.get(id);
    return talent !== undefined && branchOf(talent) === branch;
  };
  const lives = buildBranchLives(LIVES, isInBranch, today)
    .slice(0, LIVES_SHOWN)
    .map((live) => ({
      ...liveRow(live, locale, dict.lives.nameJoin),
      isFes: false,
      people: live.talentIds.map(livePersonOf),
      headCount: live.talentIds.length,
    }));

  const songs = listBranchSongs(catalog.videos, branch, roster);

  const active = roster.filter((talent) => isInBranch(talent.id) && !ENDED_IDS.has(talent.id));
  const monthDay = new Intl.DateTimeFormat(locale, {
    // 「1月4日」, "Jan 4": it fits its column on a phone.
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
  const celebrations = upcomingCelebrations(active, today, CELEBRATION_DAYS).map((next) => ({
    person: personOf(next.talentId),
    day: next.date,
    date: monthDay.format(new Date(`${next.date}T00:00:00Z`)),
    what: celebrationName(
      next,
      { ...dict.talent.frame.celebration, birthday: t.celebrations.birthday },
      locale,
    ),
  }));

  const toc = [
    { id: 'lives', label: t.toc.lives, count: lives.length },
    { id: 'songs', label: t.toc.songs, count: songs.length },
    { id: 'celebrations', label: t.toc.celebrations, count: celebrations.length },
  ].filter(({ count }) => count > 0);

  return (
    <>
      {songs[0] ? (
        <Backdrop art={[{ videoId: songs[0].id, vertical: isShorts(songs[0]) }]} />
      ) : null}
      <BranchToc items={toc} label={t.toc.aria} />
      <BranchGroups groups={groups} labels={t.groups} />
      <BranchLives
        branch={label}
        lives={lives}
        allHref={livesPath(locale)}
        labels={t.lives}
        rowLabels={dict.lives}
      />
      <BranchSongs
        songs={songs.slice(0, SONGS_SHOWN).map((video) => ({
          id: video.id,
          title: video.title,
          people: videoOwnerNames(video, nameOf, locale),
          date: formatMusicDate(video.startedAt, locale),
        }))}
        more={{
          label: fillTemplate(songs.length === 1 ? t.songs.allOne : t.songs.allOther, {
            branch: label,
            count: number.format(songs.length),
          }),
          href: musicCatalogHref(locale, { branch }),
        }}
        labels={t.songs}
      />
      <BranchCelebrations celebrations={celebrations} labels={t.celebrations} />
      {view.ended.length > 0 ? (
        <BranchSection id="ended" heading={dict.talents.endedHeading}>
          <BranchPeople people={peopleOf(view.ended)} labelledBy="ended-heading" wide />
        </BranchSection>
      ) : null}
      <BranchTotals
        label={t.totals.aria}
        note={t.airtimeNote}
        totals={[
          {
            id: 'streams',
            label: t.totals.streams,
            value:
              view.streamCount === 1
                ? t.totals.streamsOne
                : fillTemplate(t.totals.streamsOther, { count: number.format(view.streamCount) }),
          },
          {
            id: 'airtime',
            label: t.totals.airtime,
            value: formatDuration(view.liveMinutes, locale),
          },
        ]}
      />
    </>
  );
}

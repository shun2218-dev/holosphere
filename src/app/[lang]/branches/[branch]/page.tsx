import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';

import {
  type BranchMemberItem,
  BranchMembers,
  headingWithCount,
} from '@/components/BranchMembers/BranchMembers';
import { Breadcrumb } from '@/components/ui/Breadcrumb/Breadcrumb';
import { Card } from '@/components/ui/Card';
import { PageContainer } from '@/components/ui/PageContainer';
import { PageHeader } from '@/components/ui/PageHeader';
import { SummaryText } from '@/components/ui/SummaryText';
import { ENDED_IDS } from '@/data/ended-activities';
import { ROSTER_ORDER } from '@/data/roster-order';
import { getStreams, getTalents } from '@/db/queries';
import { BRANCH_PARAM, parseBranchParam } from '@/domain/branch/branch-param';
import { type BranchMember, buildBranchView } from '@/domain/branch/branch-view';
import { buildBranchSummary } from '@/domain/summary/branch-summary';
import { talentPath, talentsHref } from '@/domain/talent/talent-url';
import { BRANCH_LABELS, BRANCHES } from '@/domain/types';
import { talentRef } from '@/domain/view/refs';
import { affiliationLabel, affiliationParts } from '@/i18n/affiliation-label';
import { DEFAULT_LOCALE, isLocale, LOCALES } from '@/i18n/config';
import { getDictionary } from '@/i18n/get-dictionary';
import { localizedTalentName } from '@/i18n/talent-name';
import { JsonLd } from '@/seo/JsonLd';
import { buildBreadcrumbJsonLd, buildItemListJsonLd } from '@/seo/json-ld';
import { pageMetadata } from '@/seo/page-metadata';
import { getSiteUrl, SITE_NAME } from '@/site';
import { formatMinutes } from '@/utils/format';
import { fillTemplate } from '@/utils/template';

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
  if (!branch) return { title: dict.talents.heading };

  const label = BRANCH_LABELS[branch];
  return pageMetadata({
    locale,
    path: `/branches/${BRANCH_PARAM[branch]}`,
    title: `hololive ${label}`,
    description: fillTemplate(dict.branch.intro, { branch: label }),
  });
}

/**
 * `/branches/[branch]` — one branch: who is in it, and how much it streams.
 *
 * A branch had `BRANCHES`, `BRANCH_LABELS`, a URL param codec and a whole
 * collaboration matrix built on it, yet no view of its own — it existed only as
 * a filter value (`docs/OOUI_MODEL.md` §3.4). There is deliberately **no branch
 * collection view**: there are three, so a page listing them would
 * be navigation furniture rather than a view of data.
 *
 * An unknown segment is a 404, unlike the tag view's empty state: branches are
 * a closed vocabulary, so an id outside it is a wrong URL, not an unused value.
 *
 * **Who counts:** the head count and the first list are the active members, the
 * same number as the branch's tab and heading on `/talents`. People who graduated
 * or ended their activities are in a second list under their own heading, as in
 * the last section of `/talents` (#429).
 *
 * **No-shaming:** members are listed in roster order and carry no per-talent
 * metric at all. See `buildBranchView`'s ordering note.
 *
 * The id is checked before the `<Suspense>` boundary, so an unknown one gets a
 * real 404 status (#284): once the response streams, the status is fixed at 200.
 */
export default async function BranchPage({ params }: PageProps) {
  const { branch } = await params;
  if (!parseBranchParam(branch)) notFound();
  return (
    <Suspense
      fallback={
        <PageContainer gap="md" aria-busy="true">
          <div className="h-5 w-40 animate-pulse rounded bg-white/10 motion-reduce:animate-none" />
          <div className="h-10 w-72 animate-pulse rounded bg-white/10 motion-reduce:animate-none" />
          <div className="h-64 animate-pulse rounded-2xl bg-white/[0.04] motion-reduce:animate-none" />
        </PageContainer>
      }
    >
      <BranchContent params={params} />
    </Suspense>
  );
}

async function BranchContent({ params }: PageProps) {
  const { lang, branch: rawBranch } = await params;
  const locale = isLocale(lang) ? lang : DEFAULT_LOCALE;
  const dict = await getDictionary(locale);
  const t = dict.branch;

  const branch = parseBranchParam(rawBranch);
  // Already checked by the page; this narrows the type.
  if (!branch) notFound();

  const [roster, streams] = await Promise.all([getTalents(), getStreams()]);
  const view = buildBranchView(roster, streams, branch, ROSTER_ORDER, ENDED_IDS);
  const talentsById = new Map(roster.map((talent) => [talent.id, talent]));
  const label = BRANCH_LABELS[branch];
  const number = new Intl.NumberFormat(locale);
  const toItems = (members: readonly BranchMember[]): BranchMemberItem[] =>
    members.map((member) => {
      const talent = talentsById.get(member.talentId);
      return {
        talent: talentRef(
          member.talentId,
          talent ? { name: localizedTalentName(talent, locale), color: talent.color } : null,
          talentPath(locale, member.talentId),
        ),
        generation: affiliationLabel(member.generation, locale),
      };
    });
  const endedCount =
    view.ended.length === 1
      ? dict.talents.countOne
      : fillTemplate(dict.talents.countOther, { count: number.format(view.ended.length) });

  const stats: { id: string; label: string; value: string }[] = [
    { id: 'members', label: t.statMembers, value: number.format(view.members.length) },
    { id: 'streams', label: t.statStreams, value: number.format(view.streamCount) },
    { id: 'airtime', label: t.statAirtime, value: formatMinutes(view.liveMinutes) },
  ];

  // The branch in a sentence (#445): the members stat, and the groups of the list.
  const summary = buildBranchSummary(
    label,
    view.members,
    (talentId) => talentsById.get(talentId)?.debutDate,
    (generation) => affiliationParts(generation, locale).unit,
    dict.summary.branch,
    (value) => number.format(value),
  );

  // The active members, in the order and with the names the first list shows, so
  // `numberOfItems` is the members stat (#440, #441).
  const siteUrl = getSiteUrl();
  const memberItems = toItems(view.members);
  const branchPath = `/${locale}/branches/${BRANCH_PARAM[branch]}`;

  return (
    <PageContainer gap="md">
      <JsonLd
        data={buildBreadcrumbJsonLd(siteUrl, [
          { name: SITE_NAME, path: `/${locale}` },
          { name: dict.meta.talentsTitle, path: talentsHref(locale) },
          { name: `hololive ${label}`, path: branchPath },
        ])}
      />
      {memberItems.length > 0 ? (
        <JsonLd
          data={buildItemListJsonLd(siteUrl, {
            name: fillTemplate(t.membersAria, { branch: label }),
            items: memberItems.map(({ talent }) => ({
              name: talent.name,
              path: talentPath(locale, talent.id),
            })),
          })}
        />
      ) : null}
      <Breadcrumb href={talentsHref(locale)} label={t.backToTalents} testId="back-to-talents" />

      <PageHeader
        title={`hololive ${label}`}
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

      {view.members.length + view.ended.length === 0 ? (
        <Card as="p" padding="sm" className="text-sm text-muted" data-testid="branch-empty">
          {t.empty}
        </Card>
      ) : (
        <>
          <section
            className="grid grid-cols-3 gap-4"
            aria-label={t.activityHeading}
            data-testid="branch-stats"
          >
            {stats.map((stat) => (
              <Card key={stat.label} padding="sm">
                <p className="text-xs uppercase tracking-wide text-muted">{stat.label}</p>
                <p
                  className="mt-1 text-2xl font-semibold tabular-nums"
                  data-testid={`branch-stat-${stat.id}`}
                >
                  {stat.value}
                </p>
              </Card>
            ))}
          </section>

          <BranchMembers
            heading={t.membersHeading}
            sub={t.membersSub}
            ariaLabel={fillTemplate(t.membersAria, { branch: label })}
            members={memberItems}
            data-testid="branch-members"
          />

          <BranchMembers
            heading={headingWithCount(dict.talents.endedHeading, endedCount)}
            sub={t.endedSub}
            ariaLabel={fillTemplate(t.endedAria, { branch: label })}
            members={toItems(view.ended)}
            data-testid="branch-ended"
          />
        </>
      )}
    </PageContainer>
  );
}

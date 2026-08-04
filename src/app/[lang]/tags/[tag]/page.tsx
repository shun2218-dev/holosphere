import type { Metadata } from 'next';
import { Suspense } from 'react';

import { TalentChip } from '@/components/TalentChip/TalentChip';
import { Breadcrumb } from '@/components/ui/Breadcrumb/Breadcrumb';
import { Card } from '@/components/ui/Card';
import { DashboardCard } from '@/components/ui/DashboardCard';
import { PageContainer } from '@/components/ui/PageContainer';
import { PageHeader } from '@/components/ui/PageHeader';
import { VideoRow } from '@/components/VideoRow/VideoRow';
import { getStreams, getTalents } from '@/db/queries';
import { tagFromParam } from '@/domain/tag/tag-url';
import { buildTagView } from '@/domain/tag/tag-view';
import { talentPath, talentsHref } from '@/domain/talent/talent-url';
import { talentRef, videoRef } from '@/domain/view/refs';
import { DEFAULT_LOCALE, isLocale, type Locale, localeAlternates } from '@/i18n/config';
import { getDictionary } from '@/i18n/get-dictionary';
import { localizedTalentName } from '@/i18n/talent-name';
import { formatMinutes } from '@/utils/format';
import { fillTemplate } from '@/utils/template';

interface PageProps {
  params: Promise<{ lang: string; tag: string }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { lang, tag: rawTag } = await params;
  const locale = isLocale(lang) ? lang : DEFAULT_LOCALE;
  const dict = await getDictionary(locale);
  const tag = tagFromParam(rawTag);
  if (!tag) return { title: dict.tag.heading.replace('{tag}', '') };

  return {
    title: fillTemplate(dict.tag.heading, { tag }),
    description: fillTemplate(dict.tag.intro, { tag }),
    alternates: localeAlternates(locale, `/tags/${encodeURIComponent(tag)}`),
  };
}

// Deliberately NO `generateStaticParams`: tags are free vocabulary, so the set
// is unbounded and changes with every ingest. Rendered on demand; the `use
// cache` reads below make that cheap.

/**
 * `/tags/[tag]` — one tag's view: the streams carrying it and the talents who
 * stream it.
 *
 * Tags were the axis of three boards (`EngagementByTag`, `GameCategoryTrends`,
 * a talent's top games) with nowhere to go — you could see that a talent
 * streams a game, but not who else does (`docs/OOUI_MODEL.md` §3.5).
 *
 * Data is the two cached slices the rest of the app already shares, filtered in
 * memory by a pure builder: no new query, no request-path fetching. The whole
 * body is `<Suspense>`-bound because the params only exist at request time
 * (Cache Components' blocking-route rule), and because the `getStreams()` read
 * is the heavy one — the frame paints while it resolves.
 *
 * **No-shaming:** the talent list is in roster order and carries no rank. See
 * `buildTagView`'s ordering note.
 */
export default function TagPage({ params }: PageProps) {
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
      <TagContent params={params} />
    </Suspense>
  );
}

async function TagContent({ params }: PageProps) {
  const { lang, tag: rawTag } = await params;
  const locale = isLocale(lang) ? lang : DEFAULT_LOCALE;
  const dict = await getDictionary(locale);
  const t = dict.tag;

  // A malformed segment is an empty tag, not a 404: tags are free vocabulary,
  // and "nobody has used this" is a real, renderable answer.
  const tag = tagFromParam(rawTag) ?? '';

  const [streams, roster] = await Promise.all([getStreams(), getTalents()]);
  const view = buildTagView(streams, roster, tag);
  const talentsById = new Map(roster.map((talent) => [talent.id, talent]));

  // An ingested host with no roster row degrades to its id and the neutral
  // color (`talentRef`'s fallback) rather than vanishing — the stream is real.
  const refFor = (talentId: string) => {
    const talent = talentsById.get(talentId);
    return talentRef(
      talentId,
      talent ? { name: localizedTalentName(talent, locale), color: talent.color } : null,
      talentPath(locale, talentId),
    );
  };

  return (
    <PageContainer gap="md">
      <Breadcrumb href={talentsHref(locale)} label={t.backToTalents} testId="back-to-talents" />

      <PageHeader title={fillTemplate(t.heading, { tag })} intro={fillTemplate(t.intro, { tag })} />

      {view.streamCount === 0 ? (
        <Card as="p" padding="sm" className="text-sm text-white/60" data-testid="tag-empty">
          {t.empty}
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
          <DashboardCard
            padding="sm"
            heading={t.talentsHeading}
            sub={t.talentsSub}
            data-testid="tag-talents"
          >
            <ul
              className="flex flex-col gap-1"
              aria-label={fillTemplate(t.talentsAria, { tag })}
              data-testid="tag-talent-list"
            >
              {view.talents.map((row) => (
                <li key={row.talentId} className="flex items-center gap-3 py-1">
                  <TalentChip talent={refFor(row.talentId)} size="sm" className="flex-1" />
                  <span className="shrink-0 text-xs tabular-nums text-white/45">
                    {fillTemplate(t.talentStreams, { count: row.streamCount })}
                  </span>
                </li>
              ))}
            </ul>
          </DashboardCard>

          <DashboardCard
            padding="sm"
            heading={t.recentHeading}
            sub={fillTemplate(t.streamCount, {
              count: new Intl.NumberFormat(locale).format(view.streamCount),
            })}
            data-testid="tag-recent"
          >
            <ol
              className="flex flex-col divide-y divide-white/5"
              aria-label={fillTemplate(t.recentAria, { tag })}
            >
              {view.recent.map((stream) => (
                <VideoRow
                  key={stream.id}
                  testIdPrefix="tag-stream"
                  video={videoRef(stream.id, stream.title)}
                  talent={refFor(stream.hostId)}
                >
                  <span className="text-white/45 tabular-nums">
                    {formatStreamDay(stream.startedAt, locale)}
                  </span>
                  <span className="text-white/35 tabular-nums">
                    {formatMinutes(stream.durationMin)}
                  </span>
                </VideoRow>
              ))}
            </ol>
          </DashboardCard>
        </div>
      )}
    </PageContainer>
  );
}

function formatStreamDay(iso: string, locale: Locale): string {
  return new Intl.DateTimeFormat(locale, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(new Date(iso));
}

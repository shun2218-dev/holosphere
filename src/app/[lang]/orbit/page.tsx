import type { Metadata } from 'next';

import { CollaborationGraph } from '@/components/CollaborationGraph/CollaborationGraph';
import { StreamTimeline } from '@/components/StreamTimeline/StreamTimeline';
import { Card } from '@/components/ui/Card';
import { DashboardCard } from '@/components/ui/DashboardCard';
import { PageContainer } from '@/components/ui/PageContainer';
import { PageHeader } from '@/components/ui/PageHeader';
import { getDataset } from '@/db/queries';
import { buildCollaborationGraph } from '@/domain/graph';
import { talentPath } from '@/domain/talent-url';
import { packTimelineStreams } from '@/domain/timeline-wire';
import { DEFAULT_LOCALE, isLocale, localeAlternates } from '@/i18n/config';
import { getDictionary } from '@/i18n/get-dictionary';
import { localizeTalentNames } from '@/i18n/talent-name';

interface PageParams {
  params: Promise<{ lang: string }>;
}

export async function generateMetadata({ params }: PageParams): Promise<Metadata> {
  const { lang } = await params;
  const locale = isLocale(lang) ? lang : DEFAULT_LOCALE;
  const dict = await getDictionary(locale);
  // Bare segment title — the layout template brands it (`Collaboration Orbit —
  // HoloSphere`); OG/Twitter inherit the layout's brand block + root card.
  return {
    title: dict.meta.orbitTitle,
    description: dict.meta.orbitDescription,
    alternates: localeAlternates(locale, '/orbit'),
  };
}

/**
 * `/orbit` — the collaboration map and the stream-activity timeline (epic #222,
 * issue #225). This was the site's home page until the hub landing took that
 * slot; the visualizations are unchanged, they simply live at their own URL now
 * so the home page can be a signpost to all four sections.
 */
export default async function OrbitPage({ params }: PageParams) {
  const { lang } = await params;
  const locale = isLocale(lang) ? lang : DEFAULT_LOCALE;
  const dict = await getDictionary(locale);
  const t = dict.orbit;
  const b = t.orbit.bullets;

  // Fetched on the server from Vercel Postgres via cached (`use cache`) reads.
  // Client components must receive AGGREGATES (or the packed timeline
  // projection), never the raw stream rows — props to a client component are
  // serialized into the page payload, and at ~70k streams the raw rows once
  // bloated this page's prerendered HTML to ~26MB (and tripped V8's string
  // limit during the build's single-worker prerender).
  const { talents: roster, streams } = await getDataset();
  // Resolve display names for the active locale here, per request and outside the
  // cached read, so the localized name flows through the graph automatically.
  const talents = localizeTalentNames(roster, locale);
  const graph = buildCollaborationGraph(talents, streams);
  const timelineWire = packTimelineStreams(streams);

  return (
    <PageContainer>
      <PageHeader title={t.pageTitle} intro={t.tagline} />

      <section className="flex flex-col gap-6 sm:gap-8" aria-label="Visualizations">
        {/* Hero: the collaboration orbit is the primary view, so it gets the full
            width and the largest footprint, centered and capped so the square
            graph stays a comfortable size on wide screens. */}
        <DashboardCard
          heading={t.orbit.heading}
          tooltip={{
            label: t.orbit.tooltipLabel,
            children: (
              <>
                <p className="mb-2 text-sm font-semibold text-white">{t.orbit.tooltipTitle}</p>
                <ul className="space-y-1.5">
                  <li>
                    <span className="text-white/90">{b.ringsTerm}</span>
                    {b.ringsText}
                  </li>
                  <li>
                    <span className="text-white/90">{b.dotSizeTerm}</span>
                    {b.dotSizeText}
                  </li>
                  <li>
                    <span className="text-white/90">{b.dotColorTerm}</span>
                    {b.dotColorText}
                  </li>
                  <li>
                    <span className="text-white/90">{b.linesTerm}</span>
                    {b.linesText}
                  </li>
                  <li>
                    <span className="text-white/90">{b.hoverTerm}</span>
                    {b.hoverText}
                  </li>
                  <li>{b.filters}</li>
                </ul>
              </>
            ),
          }}
        >
          <CollaborationGraph
            graph={graph}
            labels={dict.collaborationGraph}
            talentHref={(talentId) => talentPath(locale, talentId)}
            className="mx-auto w-full max-w-3xl text-white"
          />
          {/* Honesty note: collab/solo is auto-inferred from stream metadata, so
              the network is approximate. Rendered inline (not hover-gated) so the
              caveat is always visible and reachable by assistive tech. */}
          <p className="mx-auto mt-3 max-w-3xl text-center text-xs text-white/40">
            {t.orbit.estimateNote}
          </p>
        </DashboardCard>

        {/* Secondary: stream activity + tag filter, below the hero. */}
        <Card as="article" padding="md">
          <h2 className="mb-4 text-sm font-semibold uppercase tracking-wide text-white/60">
            {t.streamActivity}
          </h2>
          <StreamTimeline wire={timelineWire} initialGranularity="month" />
        </Card>
      </section>
    </PageContainer>
  );
}

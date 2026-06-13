import { CollaborationGraph } from '@/components/CollaborationGraph/CollaborationGraph';
import { InfoTooltip } from '@/components/InfoTooltip/InfoTooltip';
import { StreamTimeline } from '@/components/StreamTimeline/StreamTimeline';
import { getDataset } from '@/db/queries';
import { buildCollaborationGraph } from '@/domain/graph';
import { packTimelineStreams } from '@/domain/timeline-wire';
import { DEFAULT_LOCALE, isLocale } from '@/i18n/config';
import { getDictionary } from '@/i18n/get-dictionary';
import { localizeTalentNames } from '@/i18n/talent-name';

interface PageParams {
  params: Promise<{ lang: string }>;
}

export default async function Home({ params }: PageParams) {
  const { lang } = await params;
  const locale = isLocale(lang) ? lang : DEFAULT_LOCALE;
  const dict = await getDictionary(locale);
  const t = dict.home;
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
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-10 bg-[#0b0b14] px-4 py-8 text-white sm:gap-12 sm:px-6 sm:py-12">
      <header className="space-y-3">
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
          Holo<span className="text-fuchsia-400">Sphere</span>
        </h1>
        <p className="max-w-2xl text-white/60">{t.tagline}</p>
      </header>

      <section className="flex flex-col gap-6 sm:gap-8" aria-label="Visualizations">
        {/* Hero: the collaboration orbit is the primary view, so it gets the full
            width and the largest footprint, centered and capped so the square
            graph stays a comfortable size on wide screens. */}
        <article className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 sm:p-6 lg:p-8">
          <div className="mb-6 flex items-center gap-2">
            <h2 className="text-xl font-semibold">{t.orbit.heading}</h2>
            <InfoTooltip label={t.orbit.tooltipLabel}>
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
            </InfoTooltip>
          </div>
          <CollaborationGraph
            graph={graph}
            labels={dict.collaborationGraph}
            className="mx-auto w-full max-w-3xl text-white"
          />
        </article>

        {/* Secondary: stream activity + tag filter, below the hero. */}
        <article className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 sm:p-6">
          <h2 className="mb-4 text-sm font-semibold uppercase tracking-wide text-white/60">
            {t.streamActivity}
          </h2>
          <StreamTimeline wire={timelineWire} initialGranularity="month" />
        </article>
      </section>
    </main>
  );
}

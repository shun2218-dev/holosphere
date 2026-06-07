import { CollaborationGraph } from '@/components/CollaborationGraph/CollaborationGraph';
import { StreamTimeline } from '@/components/StreamTimeline/StreamTimeline';
import { getDataset } from '@/db/queries';
import { buildCollaborationGraph } from '@/domain/graph';

export default async function Home() {
  // Fetched on the server from Vercel Postgres via cached (`use cache`) reads;
  // the visualizations still receive plain, serializable domain data.
  const { talents, streams } = await getDataset();
  const graph = buildCollaborationGraph(talents, streams);

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-12 bg-[#0b0b14] px-6 py-12 text-white">
      <header className="space-y-3">
        <h1 className="text-4xl font-bold tracking-tight">
          Holo<span className="text-fuchsia-400">Sphere</span>
        </h1>
        <p className="max-w-2xl text-white/60">
          An interactive view of Hololive fandom data — the collaboration network as an orbital map,
          and stream activity over time. Hover or select a talent to trace their collaborations.
        </p>
      </header>

      <section className="flex flex-col gap-8" aria-label="Visualizations">
        {/* Hero: the collaboration orbit is the primary view, so it gets the full
            width and the largest footprint, centered and capped so the square
            graph stays a comfortable size on wide screens. */}
        <article className="rounded-2xl border border-white/10 bg-white/[0.03] p-6 sm:p-8">
          <h2 className="mb-6 text-xl font-semibold">Collaboration Orbit</h2>
          <CollaborationGraph graph={graph} className="mx-auto w-full max-w-3xl text-white" />
        </article>

        {/* Secondary: stream activity + tag filter, below the hero. */}
        <article className="rounded-2xl border border-white/10 bg-white/[0.03] p-6">
          <h2 className="mb-4 text-sm font-semibold uppercase tracking-wide text-white/60">
            Stream Activity
          </h2>
          <StreamTimeline streams={streams} initialGranularity="week" />
        </article>
      </section>
    </main>
  );
}

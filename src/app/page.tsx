import { CollaborationGraph } from '@/components/CollaborationGraph/CollaborationGraph';
import { StreamTimeline } from '@/components/StreamTimeline/StreamTimeline';
import { HOLOLIVE_DATASET } from '@/data/hololive';
import { buildCollaborationGraph } from '@/domain/graph';

export default function Home() {
  const { talents, streams } = HOLOLIVE_DATASET;
  // Built on the server; the visualizations receive plain, serializable data.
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

      <section className="grid gap-10 lg:grid-cols-[1.2fr_1fr]" aria-label="Visualizations">
        <article className="rounded-2xl border border-white/10 bg-white/[0.03] p-6">
          <h2 className="mb-4 text-lg font-semibold">Collaboration Orbit</h2>
          <CollaborationGraph graph={graph} className="w-full text-white" />
        </article>

        <article className="rounded-2xl border border-white/10 bg-white/[0.03] p-6">
          <h2 className="mb-4 text-lg font-semibold">Stream Activity</h2>
          <StreamTimeline streams={streams} initialGranularity="week" />
        </article>
      </section>
    </main>
  );
}

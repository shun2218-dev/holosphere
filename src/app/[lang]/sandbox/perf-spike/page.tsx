/**
 * SPIKE (#132, throwaway) — index for the Resonance Replay bar-chart-race perf spike.
 * Links the two isolated prototype routes so each one's bundle is measured on its own in
 * the `next build` report. Deliberately unstyled (no theming): this directory is deleted
 * once the decision in `docs/spikes/resonance_replay_perf.md` is recorded.
 */
export default function PerfSpikeIndex() {
  return (
    <main style={{ padding: 24, fontFamily: 'system-ui', color: '#e2e8f0' }}>
      <h1>Resonance Replay — perf spike (#132)</h1>
      <p>
        Throwaway prototypes. Each route renders the same 10-talent × 2,000-frame bar-chart-race;
        the only difference is the rendering strategy. Open one, watch the on-screen FPS counter
        (also logged to the console), and compare the route bundles in <code>next build</code>.
      </p>
      <ul>
        <li>
          <a href="./perf-spike/recharts">Recharts (SVG) prototype →</a>
        </li>
        <li>
          <a href="./perf-spike/canvas">Canvas (2D) prototype →</a>
        </li>
      </ul>
    </main>
  );
}

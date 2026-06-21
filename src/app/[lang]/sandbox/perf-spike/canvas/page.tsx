/**
 * SPIKE (#132, throwaway) — isolated route for the Canvas prototype so its bundle is
 * reported on its own line in `next build`. {@link CanvasRace} is a plain Client
 * Component (native canvas API, SSR-safe) imported statically — it adds no chart-lib JS.
 */
import { CanvasRace } from '../CanvasRace';

export default function CanvasSpikePage() {
  return (
    <main style={{ padding: 24, fontFamily: 'system-ui', color: '#e2e8f0' }}>
      <h1>Canvas bar-chart-race</h1>
      <CanvasRace />
    </main>
  );
}

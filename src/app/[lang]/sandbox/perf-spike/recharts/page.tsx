/**
 * SPIKE (#132, throwaway) — isolated route for the Recharts prototype so its bundle is
 * reported on its own line in `next build`. Recharts loads via `next/dynamic(ssr:false)`
 * (see {@link RechartsRaceLoader}), mirroring production's guardrail.
 */
import { RechartsRaceLoader } from '../RechartsRaceLoader';

export default function RechartsSpikePage() {
  return (
    <main style={{ padding: 24, fontFamily: 'system-ui', color: '#e2e8f0' }}>
      <h1>Recharts bar-chart-race</h1>
      <RechartsRaceLoader />
    </main>
  );
}

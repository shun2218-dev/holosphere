'use client';

/**
 * SPIKE (#132, throwaway) — Recharts implementation of the Resonance Replay
 * bar-chart-race. NOT production code: no theming, no i18n, no a11y table.
 *
 * It re-renders a full SVG `BarChart` on **every animation frame**, re-sorting the bars
 * by cumulative views each step. That full re-render + reconciliation is exactly the cost
 * we measure: how many simultaneous bars can Recharts re-draw 60×/sec before it drops
 * frames? Bar/frame counts come from the URL (`?bars=40&frames=2000`) so the same build
 * drives the whole stress sweep. Fixed 720×420 surface (no `ResponsiveContainer`).
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Bar, BarChart, Cell, XAxis, YAxis } from 'recharts';

import { FpsMeter, type SpikeWindow, summarizeCosts } from './_fps';
import { makeRaceDataset, type RaceDataset } from './_mock';
import { readRaceParams } from './params';

interface BarRow {
  name: string;
  views: number;
  fill: string;
}

/** Sorted (descending) bar rows for frame `t`. */
function frameRows(dataset: RaceDataset, t: number): BarRow[] {
  const values = dataset.frames[t];
  return dataset.talents
    .map((talent, i) => ({ name: talent.name, views: values[i], fill: talent.color }))
    .sort((a, b) => b.views - a.views);
}

export function RechartsRace() {
  const { bars, frames } = readRaceParams();
  const dataset = useMemo(() => makeRaceDataset(frames, bars), [frames, bars]);

  const [rows, setRows] = useState<BarRow[]>(() => frameRows(dataset, 0));
  const [fps, setFps] = useState(0);
  const [frame, setFrame] = useState(0);

  const frameRef = useRef(0);
  const rafRef = useRef(0);

  useEffect(() => {
    const meter = new FpsMeter();
    const costs: number[] = [];
    let lastLog = 0;

    // Expose the cost sample so the profiler can read precise numbers from the page.
    (window as SpikeWindow).__spikeStats = () => ({
      label: 'recharts',
      bars: dataset.talentCount,
      ...summarizeCosts(costs),
    });

    const loop = (now: number) => {
      const value = meter.tick(now);
      const next = (frameRef.current + 1) % dataset.frameCount;
      frameRef.current = next;
      const rows = frameRows(dataset, next);

      // flushSync forces a synchronous render+commit so we time the *real* cost of
      // Recharts producing this frame (not React's concurrent, possibly-coalesced path).
      const t0 = performance.now();
      flushSync(() => {
        setRows(rows);
        setFrame(next);
      });
      const cost = performance.now() - t0;
      costs.push(cost);
      if (costs.length > 300) costs.shift();
      setFps(value);

      if (now - lastLog > 1000) {
        lastLog = now;
        console.log(
          `[spike:recharts] bars=${dataset.talentCount} fps=${value.toFixed(1)} frameMs=${cost.toFixed(1)}`,
        );
      }
      rafRef.current = requestAnimationFrame(loop);
    };

    rafRef.current = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(rafRef.current);
      (window as SpikeWindow).__spikeStats = undefined;
    };
  }, [dataset]);

  const barHeight = Math.max(120, dataset.talentCount * 26);

  return (
    <div style={{ position: 'relative', width: 720 }}>
      <Overlay label="Recharts (SVG)" fps={fps} frame={frame} dataset={dataset} />
      <BarChart
        layout="vertical"
        width={720}
        height={barHeight}
        data={rows}
        margin={{ top: 8, right: 80, bottom: 8, left: 8 }}
      >
        <XAxis type="number" domain={[0, dataset.maxValue]} hide />
        <YAxis type="category" dataKey="name" width={70} tick={{ fill: '#cbd5e1', fontSize: 11 }} />
        <Bar dataKey="views" isAnimationActive={false}>
          {rows.map((row) => (
            <Cell key={row.name} fill={row.fill} />
          ))}
        </Bar>
      </BarChart>
    </div>
  );
}

function Overlay({
  label,
  fps,
  frame,
  dataset,
}: {
  label: string;
  fps: number;
  frame: number;
  dataset: RaceDataset;
}) {
  return (
    <div
      style={{
        position: 'absolute',
        top: 8,
        right: 8,
        zIndex: 2,
        fontFamily: 'monospace',
        fontSize: 13,
        lineHeight: 1.4,
        color: '#e2e8f0',
        background: 'rgba(0,0,0,0.55)',
        padding: '6px 10px',
        borderRadius: 6,
        textAlign: 'right',
      }}
    >
      <div data-testid="spike-label">{label}</div>
      <div>
        fps <strong data-testid="spike-fps">{fps.toFixed(1)}</strong>
      </div>
      <div data-testid="spike-bars">bars {dataset.talentCount}</div>
      <div>
        frame {frame}/{dataset.frameCount}
      </div>
    </div>
  );
}

export default RechartsRace;

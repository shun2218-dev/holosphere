'use client';

/**
 * SPIKE (#132, throwaway) — native HTML5 `<canvas>` + `requestAnimationFrame`
 * implementation of the Resonance Replay bar-chart-race. NOT production code.
 *
 * Same 720-wide surface, same dataset and same {@link FpsMeter} as {@link RechartsRace}
 * — the only variable is the rendering strategy. Here we draw imperatively: interpolate
 * each talent's value between integer frames, sort by current value, lerp the bar's y
 * toward its target rank slot, and paint. This is the *true* bar-chart-race motion
 * (smooth swaps) and it costs **zero** added bundle bytes — the canvas 2D API ships with
 * the browser. Bar/frame counts come from the URL (`?bars=40&frames=2000`).
 *
 * This route is statically imported (prerendered), so params are read *after mount* to
 * keep the server shell and first client render identical (no hydration mismatch).
 */

import { useEffect, useMemo, useRef, useState } from 'react';

import { FpsMeter, type SpikeWindow, summarizeCosts } from './_fps';
import { makeRaceDataset } from './_mock';
import { DEFAULT_RACE_PARAMS, type RaceParams, readRaceParams } from './params';

const WIDTH = 720;
const LABEL_W = 70;
const PAD_R = 80;
/** Frames advanced per second of wall-clock — keeps the run ~independent of refresh rate. */
const FRAMES_PER_SEC = 60;

export function CanvasRace() {
  const [params, setParams] = useState<RaceParams>(DEFAULT_RACE_PARAMS);
  // Read the real ?bars/?frames only after mount → server shell stays the default.
  useEffect(() => setParams(readRaceParams()), []);

  const dataset = useMemo(() => makeRaceDataset(params.frames, params.bars), [params]);
  const height = Math.max(120, dataset.talentCount * 26);
  const rowH = height / dataset.talentCount;

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [fps, setFps] = useState(0);
  const [frame, setFrame] = useState(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = WIDTH * dpr;
    canvas.height = height * dpr;
    ctx.scale(dpr, dpr);
    ctx.font = '11px monospace';
    ctx.textBaseline = 'middle';

    const meter = new FpsMeter();
    const costs: number[] = [];
    const smoothY = dataset.talents.map((_, i) => i * rowH);
    let pos = 0; // fractional frame position, advanced by elapsed time
    let last = performance.now();
    let lastLog = 0;
    let raf = 0;

    (window as SpikeWindow).__spikeStats = () => ({
      label: 'canvas',
      bars: dataset.talentCount,
      ...summarizeCosts(costs),
    });

    const draw = (now: number) => {
      const value = meter.tick(now);
      const dt = (now - last) / 1000;
      last = now;
      const t0 = performance.now(); // time the synchronous draw cost
      pos = (pos + dt * FRAMES_PER_SEC) % (dataset.frameCount - 1);

      const f0 = Math.floor(pos);
      const f1 = Math.min(f0 + 1, dataset.frameCount - 1);
      const frac = pos - f0;
      const a = dataset.frames[f0];
      const b = dataset.frames[f1];

      const current = dataset.talents.map((_, i) => a[i] + (b[i] - a[i]) * frac);
      const order = dataset.talents.map((_, i) => i).sort((p, q) => current[q] - current[p]);
      const targetY = new Array<number>(dataset.talentCount);
      order.forEach((talentIdx, rank) => {
        targetY[talentIdx] = rank * rowH;
      });
      for (let i = 0; i < smoothY.length; i++) {
        smoothY[i] += (targetY[i] - smoothY[i]) * Math.min(1, dt * 8);
      }

      ctx.clearRect(0, 0, WIDTH, height);
      const usableW = WIDTH - LABEL_W - PAD_R;
      const showLabels = rowH >= 14; // skip text when bars get too thin to read
      for (let i = 0; i < dataset.talentCount; i++) {
        const y = smoothY[i];
        const w = (current[i] / dataset.maxValue) * usableW;
        ctx.fillStyle = dataset.talents[i].color;
        ctx.fillRect(LABEL_W, y + 1, w, Math.max(2, rowH - 2));
        if (showLabels) {
          ctx.fillStyle = '#e2e8f0';
          ctx.textAlign = 'right';
          ctx.fillText(dataset.talents[i].name, LABEL_W - 6, y + rowH / 2);
          ctx.textAlign = 'left';
          ctx.fillText(Math.round(current[i]).toLocaleString(), LABEL_W + w + 6, y + rowH / 2);
        }
      }

      const cost = performance.now() - t0;
      costs.push(cost);
      if (costs.length > 300) costs.shift();

      setFps(value);
      setFrame(f0);
      if (now - lastLog > 1000) {
        lastLog = now;
        console.log(
          `[spike:canvas] bars=${dataset.talentCount} fps=${value.toFixed(1)} frameMs=${cost.toFixed(1)}`,
        );
      }
      raf = requestAnimationFrame(draw);
    };

    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      (window as SpikeWindow).__spikeStats = undefined;
    };
  }, [dataset, height, rowH]);

  return (
    <div style={{ position: 'relative', width: WIDTH }}>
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
        <div data-testid="spike-label">Canvas (2D)</div>
        <div>
          fps <strong data-testid="spike-fps">{fps.toFixed(1)}</strong>
        </div>
        <div data-testid="spike-bars">bars {dataset.talentCount}</div>
        <div>
          frame {frame}/{dataset.frameCount}
        </div>
      </div>
      <canvas ref={canvasRef} style={{ width: WIDTH, height }} />
    </div>
  );
}

export default CanvasRace;

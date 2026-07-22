'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { Icon } from '@/components/ui/Icon';
import { VisuallyHidden } from '@/components/ui/VisuallyHidden';
import type { ReplayChapterView, ReplayRacerView } from '@/db/mappers';
import type { Locale } from '@/i18n/config';
import { fillTemplate } from '@/utils/template';

import type { ResonanceReplayLabels } from './labels';
import { ReplayChapters, ReplayStandings } from './ReplayStatic';
import {
  buildJourneySpark,
  chapterFraction,
  currentMax,
  fractionToFrame,
  frameTimeMs,
  racerColor,
  rankRacers,
  sparkPoints,
  valueAt,
} from './replay-model';

/**
 * The Resonance Replay player (#134) — the flagship Canvas bar-chart-race + scrubber.
 *
 * **Why Canvas (not Recharts):** the #132 perf spike measured the race and chose native `<canvas>` +
 * `requestAnimationFrame` — ~2 KB gzip, **zero** vendor bytes, ~7× the per-frame headroom of a
 * Recharts SVG re-render, and cheap enough to ship to Persona A's phone (no bundle gate needed). This
 * component is the production realization of that verdict; the throwaway `sandbox/perf-spike`
 * prototype was its reference. We deliberately avoid every heavy animation lib (Framer Motion,
 * Anime.js) — the only motion runtime is the browser's own rAF.
 *
 * **Progressive enhancement (mobile zero-JS / a11y):** the component renders the static fallback
 * ({@link ReplayStandings} bar chart + {@link ReplayChapters} cards) on the server and until mount —
 * so a no-JS request, and a `prefers-reduced-motion` user, get the complete, readable story with no
 * canvas and no animation. After mount, JS upgrades to the interactive race; the canvas is
 * `aria-hidden` and the standings table remains as the screen-reader source of truth.
 *
 * **Truthful framing (R, #134 AC):** this is a *replay of history*, never "live"/"right now". Copy
 * stays in the past/aggregate tense and the footer states the real cadence ("Updated twice daily").
 */

/** Whole-replay duration (ms), independent of frame density — a calm ~9 s "year in review". */
const REPLAY_DURATION_MS = 9_000;
/** Reduced-motion media query — mirrors the project's other motion-aware islands. */
const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

/** Width-dependent race geometry, shared by the draw loop and the play-start seed (single source). */
function raceMetrics(width: number) {
  const compact = width < 480;
  return {
    rowH: compact ? 26 : 32,
    labelW: compact ? 92 : 132,
    padR: compact ? 52 : 80,
    fontPx: compact ? 11 : 12,
  };
}

/** Fill a rounded bar (falls back to a square rect where `roundRect` is unavailable). */
function drawBar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  if (w <= 0) return;
  if (typeof ctx.roundRect === 'function') {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2));
    ctx.fill();
  } else {
    ctx.fillRect(x, y, w, h);
  }
}

/** Trim `text` with an ellipsis until it fits `maxW` px in the current `ctx` font. */
function truncateToWidth(ctx: CanvasRenderingContext2D, text: string, maxW: number): string {
  if (maxW <= 0) return '';
  if (ctx.measureText(text).width <= maxW) return text;
  let trimmed = text;
  while (trimmed.length > 1 && ctx.measureText(`${trimmed}…`).width > maxW) {
    trimmed = trimmed.slice(0, -1);
  }
  return `${trimmed}…`;
}

export interface ResonanceReplayPlayerProps {
  racers: ReplayRacerView[];
  chapters: ReplayChapterView[];
  /** ISO bounds of the evenly-spaced frame grid; frame times are reconstructed from these. */
  startedAt: string;
  endedAt: string;
  frameCount: number;
  spikeMultiplier: number | null;
  minCommentVelocity: number | null;
  computedAt: string | null;
  labels: ResonanceReplayLabels;
  locale: Locale;
  talentName: string;
}

export function ResonanceReplayPlayer({
  racers,
  chapters,
  startedAt,
  endedAt,
  frameCount,
  spikeMultiplier,
  minCommentVelocity,
  computedAt,
  labels,
  locale,
  talentName,
}: ResonanceReplayPlayerProps) {
  const lastFrame = Math.max(0, frameCount - 1);
  const startMs = useMemo(() => Date.parse(startedAt), [startedAt]);
  const endMs = useMemo(() => Date.parse(endedAt), [endedAt]);
  const colors = useMemo(() => racers.map((_, i) => racerColor(i)), [racers]);
  const numberFmt = useMemo(
    () => new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 1 }),
    [locale],
  );
  const dateFmt = useMemo(
    () =>
      new Intl.DateTimeFormat(locale, {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        timeZone: 'UTC',
      }),
    [locale],
  );
  const journey = useMemo(
    () => sparkPoints(buildJourneySpark(racers, frameCount)),
    [racers, frameCount],
  );
  const chapterPins = useMemo(
    () => chapters.map((c) => chapterFraction(c.startedAt, startMs, endMs)),
    [chapters, startMs, endMs],
  );

  const [mounted, setMounted] = useState(false);
  const [reduce, setReduce] = useState(false);
  const [playing, setPlaying] = useState(false);
  // Start on the *final* frame, so the resting view is the meaningful end-state (the final
  // standings, matching the static fallback); Play replays from the beginning.
  const [pos, setPos] = useState(lastFrame);
  const [activeChapter, setActiveChapter] = useState<number | null>(null);
  const [width, setWidth] = useState(0);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const resizeRef = useRef<ResizeObserver | null>(null);
  const posRef = useRef(lastFrame);
  const smoothYRef = useRef<number[]>([]);
  const maxRef = useRef(0);

  // --- Mount + capability detection ------------------------------------------------------------
  useEffect(() => {
    setMounted(true);
    const mql = window.matchMedia(REDUCED_MOTION_QUERY);
    const update = () => setReduce(mql.matches);
    update();
    mql.addEventListener('change', update);
    return () => mql.removeEventListener('change', update);
  }, []);

  // --- Responsive width: a callback ref observes the race container the moment it attaches (it is
  //     rendered only on the interactive path), so the backing store can be recomputed in draw. ----
  const setContainer = useCallback((node: HTMLDivElement | null) => {
    resizeRef.current?.disconnect();
    resizeRef.current = null;
    if (!node || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width ?? 0;
      if (w > 0) setWidth(w);
    });
    ro.observe(node);
    resizeRef.current = ro;
  }, []);

  // --- The imperative race draw (one frame), shared by the play loop and the paused/scrub paint --
  const draw = useCallback(
    (frame: number, dt: number, ease: boolean) => {
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (!canvas || !ctx || width <= 0 || racers.length === 0) return;

      const n = racers.length;
      const { rowH, labelW, padR, fontPx } = raceMetrics(width);
      const height = Math.max(rowH, n * rowH);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const bw = Math.round(width * dpr);
      const bh = Math.round(height * dpr);
      if (canvas.width !== bw || canvas.height !== bh) {
        canvas.width = bw;
        canvas.height = bh;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      // Target rank slots; ease the smoothed y toward them (the bar-chart-race swap).
      const order = rankRacers(racers, frame);
      const targetY = new Array<number>(n);
      order.forEach((idx, rank) => {
        targetY[idx] = rank * rowH;
      });
      let smoothY = smoothYRef.current;
      if (smoothY.length !== n) {
        smoothY = targetY.slice();
        smoothYRef.current = smoothY;
      }
      const yEase = ease ? Math.min(1, dt * 8) : 1;
      for (let i = 0; i < n; i += 1) smoothY[i] += (targetY[i] - smoothY[i]) * yEase;

      // Ease the x-axis ceiling so bars don't jump when the leader changes scale.
      const targetMax = currentMax(racers, frame);
      if (!ease || maxRef.current <= 0) maxRef.current = targetMax;
      else maxRef.current += (targetMax - maxRef.current) * Math.min(1, dt * 4);
      const max = Math.max(1, maxRef.current);

      const usableW = Math.max(16, width - labelW - padR);
      ctx.font = `${fontPx}px ui-sans-serif, system-ui, -apple-system, sans-serif`;
      ctx.textBaseline = 'middle';
      const barH = Math.max(4, rowH - 8);

      for (let i = 0; i < n; i += 1) {
        const y = smoothY[i];
        const present = valueAt(racers[i].values, frame);
        const value = present ?? 0;
        const barW = (value / max) * usableW;

        ctx.fillStyle = colors[i];
        drawBar(ctx, labelW, y + (rowH - barH) / 2, barW, barH, 6);

        ctx.fillStyle = 'rgba(226,232,240,0.92)';
        ctx.textAlign = 'right';
        ctx.fillText(truncateToWidth(ctx, racers[i].title, labelW - 12), labelW - 8, y + rowH / 2);

        if (present !== null) {
          ctx.fillStyle = 'rgba(255,255,255,0.62)';
          ctx.textAlign = 'left';
          ctx.fillText(numberFmt.format(Math.round(value)), labelW + barW + 6, y + rowH / 2);
        }
      }
    },
    [racers, colors, width, numberFmt],
  );

  // --- Play loop: advance posRef, draw every rAF, push the integer frame to React (thumb/readout) -
  useEffect(() => {
    if (!playing || !mounted || reduce || width <= 0) return;

    // Seed easing state at the current position so playback starts without a jump.
    const { rowH } = raceMetrics(width);
    const seedOrder = rankRacers(racers, posRef.current);
    const seedY = new Array<number>(racers.length);
    seedOrder.forEach((idx, rank) => {
      seedY[idx] = rank * rowH;
    });
    smoothYRef.current = seedY;
    maxRef.current = currentMax(racers, posRef.current);

    let last = performance.now();
    let lastInt = -1;
    let raf = 0;
    const tick = (now: number) => {
      const dtMs = now - last;
      last = now;
      // Advance by elapsed wall-clock, so the whole replay takes ~REPLAY_DURATION_MS regardless of
      // the display's refresh rate.
      let p = posRef.current + (dtMs / REPLAY_DURATION_MS) * lastFrame;
      let done = false;
      if (p >= lastFrame) {
        p = lastFrame;
        done = true;
      }
      posRef.current = p;
      draw(p, dtMs / 1000, true);
      const intFrame = Math.floor(p);
      if (done) {
        setPos(lastFrame);
      } else if (intFrame !== lastInt) {
        lastInt = intFrame;
        setPos(p);
      }
      if (done) {
        setPlaying(false);
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, mounted, reduce, width, racers, lastFrame, draw]);

  // --- Paused / scrub / resize paint: redraw the current frame once (skipped while playing) ------
  useEffect(() => {
    if (playing) return;
    posRef.current = pos;
    draw(pos, 0, false);
  }, [pos, playing, draw]);

  // --- Controls --------------------------------------------------------------------------------
  const atEnd = pos >= lastFrame - 1e-6;

  const onPlayToggle = useCallback(() => {
    if (playing) {
      setPlaying(false);
      return;
    }
    // Replaying from the end restarts at the beginning; resuming mid-journey continues in place.
    if (posRef.current >= lastFrame - 1e-6) {
      posRef.current = 0;
      setPos(0);
      setActiveChapter(null);
    }
    setPlaying(true);
  }, [playing, lastFrame]);

  const onScrub = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const v = Number(e.target.value);
    setPlaying(false);
    posRef.current = v;
    setPos(v);
  }, []);

  const seekToChapter = useCallback(
    (index: number) => {
      const frame = fractionToFrame(chapterPins[index] ?? 0, frameCount);
      setPlaying(false);
      posRef.current = frame;
      setPos(frame);
      setActiveChapter(index);
    },
    [chapterPins, frameCount],
  );

  const currentDate = dateFmt.format(new Date(frameTimeMs(startMs, endMs, frameCount, pos)));
  const posFraction = lastFrame > 0 ? pos / lastFrame : 0;
  const scrubStep = Math.max(lastFrame / 600, 0.001);

  const detectionNote =
    spikeMultiplier != null && minCommentVelocity != null
      ? fillTemplate(labels.detectionNote, {
          multiplier: spikeMultiplier,
          floor: minCommentVelocity,
        })
      : null;
  const asOf = computedAt
    ? fillTemplate(labels.dataAsOf, {
        date: new Intl.DateTimeFormat(locale, {
          year: 'numeric',
          month: 'short',
          day: 'numeric',
        }).format(new Date(computedAt)),
      })
    : null;

  // --- Static fallback: server render, no-JS, and reduced-motion all get the readable story ------
  const showInteractive = mounted && !reduce;

  return (
    <div data-testid="resonance-replay-player">
      {showInteractive ? (
        <>
          {/* The race. The canvas is decorative (aria-hidden); the standings table below is the
              accessible equivalent. */}
          <div
            ref={setContainer}
            className="w-full"
            role="img"
            aria-label={fillTemplate(labels.raceAria, { name: talentName })}
          >
            {/* Decorative: the parent `role="img"` collapses this subtree for AT; the accessible
                equivalent is the standings table below. */}
            <canvas ref={canvasRef} className="block w-full" />
          </div>

          {/* Timeline: the journey sparkline backdrop + chapter pins + the playhead. */}
          <div className="mt-4">
            <div className="relative h-12 w-full" data-testid="replay-timeline">
              {journey && (
                <svg
                  viewBox="0 0 100 100"
                  preserveAspectRatio="none"
                  className="absolute inset-0 h-full w-full"
                  aria-hidden="true"
                >
                  <polyline
                    points={journey}
                    fill="none"
                    stroke="rgba(232,121,249,0.55)"
                    strokeWidth={1.5}
                    vectorEffect="non-scaling-stroke"
                    strokeLinejoin="round"
                  />
                </svg>
              )}
              {/* Playhead */}
              <div
                className="absolute top-0 bottom-0 w-px bg-white/70"
                style={{ left: `${posFraction * 100}%` }}
                aria-hidden="true"
              />
              {/* Chapter pins */}
              {chapters.map((chapter, i) => (
                <button
                  key={`${chapter.videoId}-${chapter.startedAt}`}
                  type="button"
                  onClick={() => seekToChapter(i)}
                  data-testid={`replay-chapter-pin-${i}`}
                  className="absolute top-1 grid h-6 w-6 -translate-x-1/2 place-items-center rounded-full text-sm transition hover:scale-125 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-fuchsia-400"
                  style={{ left: `${(chapterPins[i] ?? 0) * 100}%` }}
                  aria-label={fillTemplate(labels.chapterPinAria, {
                    title: chapter.title,
                    ratio: chapter.spikeRatio,
                    date: dateFmt.format(new Date(chapter.startedAt)),
                  })}
                  title={chapter.title}
                >
                  <Icon name={activeChapter === i ? 'star' : 'sparkles'} className="h-3.5 w-3.5" />
                </button>
              ))}
            </div>

            {/* Transport row: play/pause + the accessible range scrubber + the date readout. */}
            <div className="mt-2 flex items-center gap-3">
              <button
                type="button"
                onClick={onPlayToggle}
                data-testid="replay-play"
                aria-pressed={playing}
                className="shrink-0 rounded-full border border-white/15 bg-white/5 px-4 py-1.5 text-sm font-medium text-white transition hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-fuchsia-400"
              >
                {playing ? labels.pause : atEnd ? labels.restart : labels.play}
              </button>
              <input
                type="range"
                min={0}
                max={lastFrame}
                step={scrubStep}
                value={pos}
                onChange={onScrub}
                data-testid="replay-scrubber"
                aria-label={labels.scrubberLabel}
                aria-valuetext={currentDate}
                className="h-1.5 flex-1 cursor-pointer appearance-none rounded-full bg-white/15 accent-fuchsia-400"
              />
              <span
                className="w-24 shrink-0 text-right text-xs tabular-nums text-white/55"
                data-testid="replay-date"
              >
                {currentDate}
              </span>
            </div>
          </div>

          {/* Accessible equivalent of the canvas race. */}
          <VisuallyHidden>
            <ReplayStandings racers={racers} labels={labels} locale={locale} />
          </VisuallyHidden>
        </>
      ) : (
        // Server render / no-JS / reduced-motion: the complete story without a single byte of canvas.
        <div data-testid="resonance-replay-static">
          <ReplayStandings racers={racers} labels={labels} locale={locale} />
        </div>
      )}

      {/* Fandom events — always visible, readable cards (interactive seek when the race is live). */}
      <section className="mt-8" aria-label={labels.chaptersHeading}>
        <h3 className="text-sm font-semibold text-white/80">{labels.chaptersHeading}</h3>
        <p className="mt-0.5 mb-3 text-xs text-white/50">{labels.chaptersSub}</p>
        <ReplayChapters
          chapters={chapters}
          labels={labels}
          locale={locale}
          onSeek={showInteractive ? seekToChapter : undefined}
          activeIndex={showInteractive ? activeChapter : null}
        />
      </section>

      {/* Honest provenance + the detection caveat — never "live"/"right now". */}
      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-white/40">
        <span data-testid="replay-cadence">{labels.cadence}</span>
        {asOf && <span data-testid="replay-as-of">{asOf}</span>}
        {detectionNote && <p className="w-full text-white/35">{detectionNote}</p>}
      </div>
    </div>
  );
}

export default ResonanceReplayPlayer;

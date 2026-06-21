# Spike: Resonance Replay bar-chart-race — render perf & bundle size

_Status: decision artifact (spike) · Issue: [#132](https://github.com/shun2218-dev/holosphere/issues/132) · Part of epic [#131](https://github.com/shun2218-dev/holosphere/issues/131) · Date: 2026-06-21_

> **TL;DR — the gate is PASSED, on Canvas.** The smooth bar-chart-race **can** ship
> without violating the [bundle guardrail](../UI_SPEC.md) (UI_SPEC §4.1) — **if it is built on a
> native `<canvas>` + `requestAnimationFrame`, not Recharts.** Canvas adds **~2 KB gzip**
> and renders a frame in **0.5–2.8 ms** at every size we tested; Recharts adds **~95 KB
> gzip _per chart surface_** (and is **not shared** across dynamic-import sites) and is
> **~7× more expensive per frame**, crossing the 60 fps budget at ~130 simultaneous bars.
> **Recommendation for [#134](https://github.com/shun2218-dev/holosphere/issues/134):
> build the race on Canvas; render the static chapter-story line on the _existing_
> Recharts surface (no new chunk).**

---

## 1. What the gate actually is

The binding guardrail (UI_SPEC §4.1): _"Recharts … must be dynamically imported and
code-split so a Persona A mobile request transfers [it] only [if] the specific component
that needs it is on that route."_ It is **qualitative** — there is no fixed KB ceiling.
So the spike's job is to answer two concrete questions for the race:

1. **Bundle:** how many bytes does each rendering strategy add, and can recharts be kept
   off the mobile path the way `GrowthChartLoader` already does?
2. **Frame rate:** can each strategy sustain 60 fps animating a talent's dense history,
   and where is its boundary?

## 2. Method

Two throwaway prototypes under `src/app/[lang]/sandbox/perf-spike/` render the **same**
race — the same seeded, delta-on-change mock dataset (`_mock.ts`: 10 talents × 2,000 daily
frames, with surge spikes + plateaus mirroring `video_stats_history`), the same 720-wide
surface, the same `FpsMeter` — differing **only** in the renderer:

- **`RechartsRace.tsx`** — a Recharts SVG `BarChart`, re-sorted and re-rendered every frame,
  loaded via `next/dynamic({ ssr:false })` (production's guardrail pattern).
- **`CanvasRace.tsx`** — native `<canvas>` 2D, imperative draw with interpolated smooth
  bar re-ordering, in one `requestAnimationFrame` loop.

**Bundle** numbers are gzipped sizes of the emitted chunks from a production
`next build` (`VERCEL= npm run build`), identified by content markers.

**Frame cost** is measured as **time to produce one rendered frame**, not rAF-callback
rate. _This distinction is the crux of the measurement_ (see §4): raw rAF rate reads a
flat 60 for both renderers even when Recharts is dropping frames, because React renders
concurrently. So Canvas times its synchronous `draw`, and Recharts times a **`flushSync`**
commit — an apples-to-apples "ms to put this frame on screen." Max sustainable FPS =
`min(60, 1000 / avg-ms)`. Bars were swept 10 → 160 via a `?bars=N` URL knob.

Environment: Apple Silicon laptop, Chrome (production `next start`). **Absolute ms are
machine-specific; the _ratio_ between renderers is the portable finding** (see §6 caveat).

## 3. Bundle results

| Artifact | Raw | Gzip | Notes |
| --- | ---: | ---: | --- |
| **Recharts library chunk** | **329 KB** | **~95 KB** | Lazy chunk; the cost desktop pays when a recharts surface mounts. |
| Recharts spike wrapper (our component, no lib) | 23.8 KB | 8.5 KB | The race code itself. |
| **Canvas prototype** (component + mock + meter) | **4.2 KB** | **~2.1 KB** | **Entire** marginal cost. The 2D API is native → **0** added vendor bytes. |

**Finding A — Recharts ≈ 95 KB gzip / 329 KB parsed per surface.** That is the weight the
guardrail exists to keep off mobile. Canvas's entire footprint is **~2 KB gzip** and ships
fine to mobile too.

**Finding B — Recharts is NOT shared across dynamic-import sites (in this Turbopack
build).** The production build emitted **two** recharts chunks of _identical_ raw size
(337,025 B each): the talent page's `GrowthChartCanvas` loads one
(`…/[talentId]/page/react-loadable-manifest.json` → chunk `0mgno…`), the spike's race
loads a **separate** copy (`…/perf-spike/recharts/page/…` → chunk `2tndx…`). So a **third**
recharts surface — which a recharts-based Resonance Replay would be — would add **another
~95 KB gzip copy**, not reuse the existing one. This makes "just use Recharts again" the
_expensive_ option, and is the strongest single argument against it.

## 4. Frame-cost results (the boundary sweep)

Per-frame render cost (avg over 300 frames) and the resulting sustainable FPS:

| Bars | Recharts SVG nodes | Recharts ms/frame (avg · p95) | Recharts max FPS | Canvas ms/frame (avg · p95) | Canvas max FPS |
| ---: | ---: | ---: | :---: | ---: | :---: |
| **10** | 105 | 3.54 · 4.9 | **60** | 0.50 · 0.8 | **60** |
| **40** | 345 | 5.50 · 6.2 | **60** | 1.35 · 2.3 | **60** |
| **80** | 665 | 8.92 · 9.6 | **60** | 2.29 · 3.3 | **60** |
| **160** | 1,305 | 19.12 · 21.1 | **52** ⚠️ | 2.79 · 3.9 | **60** |

**Finding C — at the _realistic_ race size (≤ ~15 bars), both hit 60 fps on desktop.** A
bar-chart-race only ever shows a handful of bars; at 10 bars Recharts is a comfortable
3.5 ms. So on a dev-class desktop, **FPS alone does not decide this** — bundle does.

**Finding D — Recharts has a hard SVG-reconciliation cliff; Canvas does not.** Recharts
cost scales with DOM/SVG node count and crosses the 16.7 ms (60 fps) budget at **~130
bars** (19 ms / 52 fps at 160). Canvas is immediate-mode — cost is a flat ~0.5–2.8 ms with
**7× headroom** at every size. The race won't show 160 bars, but this headroom is exactly
what protects the **mobile** experience (next point).

**Methodology note (why this isn't the naïve number):** a raw rAF-rate counter reported a
flat **60 fps for Recharts even at 160 bars**, because `setState` inside rAF renders
concurrently and the loop keeps firing on vsync while commits silently coalesce/drop. Only
the `flushSync` per-frame timing exposes the real 19 ms cost. Trust the ms column, not a
rAF tick rate.

## 5. The mobile argument (decisive)

Resonance Replay targets the **same Persona A mobile path** the guardrail protects.
Mid-range phones run main-thread work **~4–6× slower** than this test machine. Applying
that multiplier to the **10-bar** (realistic) numbers:

| | Desktop avg | ×5 (mid phone, est.) | Verdict on mobile |
| --- | ---: | ---: | --- |
| Recharts, 10 bars | 3.54 ms | **~18 ms** | **at/over** the 16.7 ms budget → risk of jank |
| Canvas, 10 bars | 0.50 ms | **~2.5 ms** | comfortably smooth |

So even at the realistic bar count, a **Recharts** race is a coin-flip on a real phone,
while **Canvas** keeps a wide margin — on top of shipping ~93 KB gzip less to that phone.

## 6. Caveats & threats to validity

- **Absolute ms are machine-specific.** Reported numbers are one laptop in Chrome; treat
  the **ratio** (Canvas ≈ 7× cheaper) and the **bundle bytes** (deterministic) as the
  portable findings. The ×5 mobile figure in §5 is an industry rule-of-thumb estimate, not
  a measurement.
- **Realistic race ≤ ~15 bars.** The 80/160-bar rows exist to _map the boundary_, not
  because the feature renders that many bars.
- **Recharts could be made smooth** at small bar counts on desktop — the case against it is
  **bundle + mobile + per-surface duplication (Findings A/B/E)**, not desktop FPS.
- **Recharts duplication** (Finding B) is this Turbopack build's behavior for independent
  `next/dynamic` sites; a deliberately shared loader could dedupe it, but that is extra
  complexity Canvas sidesteps entirely.
- The chapter-story **line** chart was not separately benchmarked; a single `dot={false}`
  line is one SVG path (cheap) and the existing `GrowthChartCanvas` already ships it within
  the guardrail — see the recommendation.

## 7. Decision & recommendation for #134

**The bar-chart-race clears the gate — built on Canvas. Do not build it on Recharts.**

1. **Bar-chart-race → native `<canvas>` + `requestAnimationFrame`.** It satisfies the
   bundle guardrail outright (~2 KB gzip, 0 vendor bytes, safe to ship to mobile), delivers
   the true smooth re-ordering motion, and holds 60 fps with ~7× headroom. The gated
   stretch in the roadmap is therefore **GO** — but specifically on Canvas. The throwaway
   `CanvasRace.tsx` here is the reference for the production component.

2. **Chapter-annotated story line → reuse the _existing_ Recharts `GrowthChartCanvas`
   surface** (already desktop-only, `matchMedia`-gated, mobile zero-JS), and overlay the
   comment-velocity chapter markers as lightweight SVG/DOM annotations. This adds the story
   **without a second recharts chunk** (avoids Finding B). The line ships regardless of the
   race, exactly as the roadmap requires.

3. **Keep the discipline.** Any recharts stays behind `next/dynamic({ ssr:false })` + the
   desktop `matchMedia` gate; the Canvas race is cheap enough to also serve mobile (give it
   a reduced-motion / static fallback per a11y, but no bundle gate needed).

**Net:** Resonance Replay can ship its flagship animation **and** honour the guardrail —
the two are only in tension if we reach for Recharts. We don't.

---

## Appendix — reproducing

```bash
# Build + inspect the recharts chunk (gzip) and the canvas component chunk:
VERCEL= npm run build
for f in .next/static/chunks/*.js; do grep -q recharts-surface "$f" && \
  echo "$(basename "$f") gzip=$(gzip -c "$f" | wc -c)B"; done

# FPS sweep: VERCEL= npm run start:local, then open and read window.__spikeStats():
#   /en/sandbox/perf-spike/canvas?bars=10      (10 → 160)
#   /en/sandbox/perf-spike/recharts?bars=10
```

> The `src/app/[lang]/sandbox/perf-spike/` directory was **throwaway** and was **deleted when #134
> landed** (the production Canvas race lives in `src/components/ResonanceReplay/`). This document is
> the durable deliverable; the reproduction commands above are retained for historical context only.

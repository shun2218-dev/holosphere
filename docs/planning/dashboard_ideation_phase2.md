# Dashboard Ideation — Phase 2: Technical Refinement & Feasibility

_Status: feasibility artifact (NOT a committed spec) · Audience: engineering (backend, frontend, DB) + product · Session date: 2026-06-17_

> **What this is.** The engineering pressure-test of the six concepts from
> [`dashboard_ideation_phase1.md`](./dashboard_ideation_phase1.md). For each idea we
> give a **traffic-light feasibility verdict** and a **concrete build strategy** grounded
> in this codebase's actual architecture — not a generic "it's heavy" hand-wave.
>
> **What this is NOT.** Still not a roadmap. Phase 3 decides *what ships and in what
> order* by weighing operational cost × user demand × uniqueness. Here we only answer
> "**can** we build it, and **how**, the HoloSphere way?"

**Grounding read before the session** (the real constraints, with sources):

| Constraint | Reality in this repo | Source |
| --- | --- | --- |
| **Metrics cadence** | Sweep runs **every 12h**; history is **delta-on-change** → ≤ ~2 samples/day/video, fewer once a video plateaus. **No realtime.** | `.github/workflows/refresh-metrics.yml` (`0 */12 * * *`); `schema.ts` `videoStatsHistory` doc |
| **Quota headroom** | Metrics sweep already ~6.7k YouTube units/day of a 10k/day ceiling. Cranking cadence is **not** free. | `docs/YOUTUBE_API_RULES.md` §2; memory |
| **Derived-analytics precedent** | Nightly job (`30 0 * * *`) scans `streams`+`video_stats`, writes rollups via pure unit-tested `_*.ts` modules. **Zero YouTube API.** | `src/scripts/refresh-analytics.ts`; `.github/workflows/refresh-analytics.yml` |
| **Read path = cache** | Every `queries.ts` read is `'use cache'` + `cacheLife('hours')` + `cacheTag(...)`. Viral traffic hits the cache, DB sees ~1 query/revalidation window. | `src/db/queries.ts` |
| **History index** | PK `(video_id, captured_at)` backs per-video/per-talent newest-first range scans. **Cross-video ranking does not ride this index.** | `schema.ts` `videoStatsHistory` |
| **Heavy viz pattern** | Recharts is desktop-only via `next/dynamic({ssr:false})` + matchMedia; mobile gets zero-JS SVG (`src/domain/sparkline.ts`). Series capped server-side (`MAX_GROWTH_ROWS`). | `src/db/queries.ts` `getTalentGrowth`; memory |

---

## 1. The Discussion

> Participants — **BE** (Backend Engineer), **FE** (Frontend Tech Lead), **DBA**
> (Database Administrator).

**DBA:** Before we touch a single idea, let me set the one rule that decides all of them.
`video_stats_history` has a primary key of `(video_id, captured_at)`. That means anything
shaped like "give me *this video's* or *this talent's* history, newest first" is a clean
backward index scan — cheap, already proven by `getTalentGrowth`. But the second anyone
says "rank **all** videos by recent velocity," that's a cross-video query. The PK can't
help it; it's a full scan. So my blanket position: **no cross-video computation on the
request path, ever.** It runs nightly, it emits a *small* result.

**BE:** Which is exactly the pattern we already have. `refresh-analytics.ts` does one scan
of `streams` + `video_stats` every night and writes three rollups — `talent_terms`,
`talent_milestones`, and the keyed-JSONB `analytics_snapshots`. The pure math lives in
unit-tested `_terms.ts` / `_milestones.ts` / `_associations.ts`. Z-scores, anomaly
detection, ETA regressions — they're all just new `_*.ts` modules feeding the same nightly
job. We are not inventing an architecture; we're adding accumulators to one that exists.

**FE:** And on my side the meltdown question is already answered. Every read in
`queries.ts` is `'use cache'` with `cacheLife('hours')` and a `cacheTag`. If "Now Rising"
goes viral and 50k people load it in an hour, the database serves it **once** per
revalidation window — everything else is the Next.js cache. The danger was never reads;
it's whether I'm shipping raw history rows to the *browser*. As long as the payload is
small and pre-shaped, a viral dashboard is a non-event.

**DBA:** Good. Then let's go idea by idea. **Now Rising** — velocity z-score.

**BE:** Velocity per video is `Δviews / Δt` between the two newest history rows. The
z-score needs each talent's *baseline*: the mean and standard deviation of their videos'
velocities. That's a per-talent aggregate over all their videos — pure cross-video work.
Nightly. I emit a curated "top N rising per talent / overall" list.

**DBA:** Storage question: small ranked list, or per-video table? If it's just "the 20
hottest videos right now," that's an `analytics_snapshots` key — `now_rising` — one JSONB
row, read whole, like `activity_heatmap` already is. If you want *every* video's velocity
queryable per-talent, that's a real table, `video_velocity`, indexed on `talent_id`,
mirroring `talent_milestones`.

**BE:** Start with the JSONB snapshot. It's the cheapest thing that delivers the feature,
and `getAnalyticsSnapshots()` already reads that table whole and cached.

**FE:** Render side is trivial — a ranked list with a flame icon and a tiny sparkline. The
sparkline is the zero-JS SVG from `sparkline.ts`, no Recharts, works on mobile. **Green
from me.** One caveat I'll flag loudly: Phase 1 wrote "the number *ticks*." It can't. The
freshest velocity is 12 hours old. We render an honest "▲ rising over the last 24h," not a
fake live counter. That's the truthful-data principle, not a nice-to-have.

**DBA:** Agreed. **Now Rising → Green**, on a nightly snapshot.

**BE:** **Devotion Index** is the easiest of the lot. `likes/views` and `comments/views`
are arithmetic on `video_stats` — the *current* meter doesn't even need history. The
*trend* version reads the talent's history, which is PK-friendly. Only real rule: hidden
likes/comments are `NULL`, and the ratio must **exclude** them, never divide by or coerce
to zero — that's already a documented invariant.

**DBA:** Cheap reads, no cross-video scan. **Green.**

**FE:** Two textures — a warm glow for likes, a buzz for comments — plus a sparkline.
Light. **Green.** Lowest-risk idea on the board; partly shippable without history at all.

**DBA:** **The Comeback** — anomaly detection. This one's more interesting than it looks.

**BE:** Here's the elegant part: a dormant video *stops generating history rows* because
of delta-on-change. So "dormant for weeks, then a fresh row with a big delta" is the
signal *built into the table's shape*. I compute, per video, the latest delta-rate versus
its own historical median, nightly, and flag the outliers. Cross-video → nightly rollup,
same `analytics_snapshots` pattern, key `comebacks`.

**DBA:** The scan is the same full-history pass the nightly job already affords, so infra
is fine. My only worry is table growth over time — if a comeback fires, that video starts
emitting rows again, which is correct but adds volume. Bounded, not free. I'd add a
`captured_at` BRIN index later if we ever do time-range scans across the whole table.

**BE:** The honest risk isn't infra, it's the **algorithm**. With only ~2 samples a day,
"sudden" is day-resolution, and tiny videos will flap — a jump from 40 to 90 views is
+125% but meaningless. I need a dual threshold: a relative spike **and** a minimum
absolute delta, plus maybe comment-velocity as a confirming second signal like Phase 1
suggested. That's real tuning work in a `_comeback.ts` module with a proper test fixture.

**FE:** Output is a small list → render is trivial, **green on my side.** So the idea as a
whole is **Yellow** — feasible, but gated on getting the detector's false-positive rate
down, not on plumbing.

**DBA:** **Yellow**, data-science risk. **Milestone Crystal Ball** next.

**BE:** Per-*video* ETA — "this video hits 1M in ~9 days" — is a linear fit on recent
history, PK-friendly read, computed nightly with a confidence band. Totally doable.

**DBA:** But Phase 1 also said "Road to 100M **channel** views." We don't store channel
totals. `video_stats` is per-video only. Channel-level needs `channels.list` — which is 1
quota unit, cheap — added to a sweep. That's a genuine scope addition, not a rendering
trick. Flag it for Phase 3.

**BE:** Right. And the prediction must be honest: sparse, noisy data means a single ETA
date is a lie. We store a **range** and only surface a countdown when velocity is actually
meaningful — a plateaued video doesn't get a fake "1M in 400 days" banner.

**FE:** The countdown ring is light — I can interpolate the bar's creep *client-side* from
the last-known velocity so it feels alive between sweeps, clearly labelled "estimated."
Render's green. Verdict **Yellow**: per-video is nearly green, channel-level needs new
ingestion, and the honesty/quality bar is the real work.

**DBA:** **Resonance Replay.** This is the one that scares me on your side, FE.

**FE:** Correct. An animated bar-chart-race that scrubs across every video × every
timestamp is potentially thousands of points streamed to the browser, animated. Recharts
is *already* our desktop-only, dynamically-imported heavy component, and a race animation
is heavier still — possibly a different lib or a canvas. With our strict bundle guardrail,
the full vision is **Red** until I do a spike to measure payload and frame cost.

**BE:** I can de-risk most of it server-side. The replay shouldn't query raw history at
request time — I precompute, nightly, a **downsampled, pre-binned** frame set per talent
(capped like `MAX_GROWTH_ROWS`) plus the **chapter markers** from comment-velocity spikes.
The event detection is the cheap, high-value core and it's just another `_*.ts` module.

**DBA:** And per-talent reads ride the PK, but reading *all* of a talent's videos across
the full range is the heaviest read we'd have — another reason to ship a compact JSONB
payload, not a live query.

**FE:** So I'd split it: the **chapter-annotated story** (downsampled line + event markers)
is **Yellow** and genuinely achievable. The **smooth bar-chart-race** is a **Red**
stretch goal pending a perf spike. And remember the cadence — at 2 samples/day the
"animation" is day-resolution; we frame it as a *journey montage*, not smooth video.

**DBA:** Fair split. Last one — **Fandom Pulse**, the bonus.

**BE:** Because every sweep stamps the whole roster with the *same* `captured_at`, I can
bucket by sweep and sum the deltas across all videos. The output is a single short series
— two points a day over whatever window — so it's tiny. One nightly `analytics_snapshots`
key, `fandom_pulse`.

**DBA:** Full-table aggregation, but it collapses to a handful of numbers and it's
nightly. **Green.**

**FE:** One ambient line on the homepage, dead light to render. **Green** — but the
Phase 1 framing "is the fandom awake **right now**" is a realtime promise we can't keep.
It's "fandom activity, updated twice daily." Same heartbeat feeling, honest label.

**BE:** So the through-line for the whole session: every one of these is the *same*
architecture we already run — a pure module, a nightly accumulator, a small rollup, a
cached read. The differences are only (a) how hard the *math* is to get right (Comeback,
Crystal Ball) and (b) how heavy the *client viz* is (Resonance Replay). Nothing here
threatens the database or the request path.

**DBA:** Agreed. Materialized views came up in the brief — my call is **don't**. Our
rollup-table + nightly-script pattern does the same job, is already tested and deployed,
and is easier to reason about than MV refresh semantics. Stay consistent.

**FE:** And nothing new on the request path means nothing new can melt down. Ship the math
to the nightly job, ship small payloads to the cache, keep heavy viz desktop-only and
dynamically imported. Write it up.

---

## 2. Feasibility Assessment (Traffic Lights)

| Idea | Verdict | Core risk | One-line strategy |
| --- | --- | --- | --- |
| 1. **Now Rising** (velocity z-score) | 🟢 **Green** | None infra; honesty of "live" framing | Nightly velocity + per-talent z-score → `analytics_snapshots: now_rising` (JSONB list) |
| 2. **Devotion Index** (ratios) | 🟢 **Green** | NULL-safe ratios | Arithmetic on `video_stats` (current) + PK read for trend; per-talent rollup |
| 3. **The Comeback** (anomaly) | 🟡 **Yellow** | Detector false-positive rate on sparse data | Nightly per-video spike-vs-baseline in `_comeback.ts` → `analytics_snapshots: comebacks` |
| 4. **Crystal Ball** (ETA) | 🟡 **Yellow** | Channel-level needs new fetch; prediction honesty | Per-video linear fit + confidence band nightly; **channel views need `channels.list`** |
| 5. **Resonance Replay** (replay) | 🟡 **Yellow** (story) / 🔴 **Red** (race) | Client viz weight + bundle | Nightly downsampled frames + comment-spike chapters; race anim gated on FE perf spike |
| ★ **Fandom Pulse** (aggregate) | 🟢 **Green** | "Realtime" framing | Nightly sum-of-deltas per sweep bucket → `analytics_snapshots: fandom_pulse` |

**Reading the lights:** 🟢 = build with existing patterns, no new risk. 🟡 = feasible, but
one specific thing must be solved first (an algorithm or a small scope addition). 🔴 =
needs a de-risking spike before committing.

---

## 3. Recommended Architecture & Implementation Strategy

### 3.1 The golden rule (applies to all six)
**Compute nightly, read cached, render small.** Every metric here is derived by extending
`src/scripts/refresh-analytics.ts` with new pure, unit-tested `_*.ts` accumulator modules
(the established `_terms` / `_milestones` / `_associations` pattern). **Nothing computes
z-scores, anomalies, or regressions on the request path.** This is non-negotiable per the
DBA's cross-video rule and `docs/ARCHITECTURE.md` §3.

### 3.2 Storage decisions
- **Curated lists & single series** → reuse `analytics_snapshots` (keyed JSONB, read whole
  by `getAnalyticsSnapshots()`): new keys `now_rising`, `comebacks`, `fandom_pulse`.
  Cheapest path; no migration beyond seeding keys.
- **Per-talent / per-video structured data needing indexed lookups** → new tables mirroring
  `talent_milestones` (composite PK + `talent_id` index):
  - `video_velocity` *(only if "every video's velocity, per talent" is needed beyond the top-N snapshot)*.
  - `milestone_predictions` for Crystal Ball ETAs + confidence bands (per video; later per channel).
- **Resonance Replay** → a compact, downsampled, pre-binned JSONB payload per talent
  (capped like `MAX_GROWTH_ROWS`), **not** a raw-history query. Could be a `talent_replay`
  table keyed on `talent_id`, or a per-talent snapshot.
- **Materialized views: not recommended.** The rollup-table + nightly-script pattern is
  already deployed, tested, and simpler to reason about. Stay consistent.

### 3.3 Indexing & DB load
- Per-video / per-talent reads ride the existing `(video_id, captured_at)` PK and
  `streams_host_id_idx` — no new index for the read path.
- Cross-video work is nightly-only; it pays the same full-history scan the analytics job
  already affords.
- If `video_stats_history` grows enough to need whole-table time-range scans, add a
  **`captured_at` BRIN index** (cheap, append-friendly) — defer until volume warrants it.

### 3.4 Next.js 16 cache boundaries (meltdown protection)
- Every new read is a `'use cache'` entry point with `cacheLife('hours')` and a precise
  `cacheTag` — identical to existing `queries.ts` reads. **A viral dashboard hits the
  cache; the DB sees ~1 query per revalidation window.**
- Tag new snapshot reads with `ANALYTICS_TAG`; tag per-talent reads with `talentTag(id)`.
- Have the **nightly job call `revalidateTag(ANALYTICS_TAG)`** after its UPSERTs so fresh
  rollups appear promptly instead of waiting out the full ISR window. (Fine-grained
  metrics-sweep invalidation is still listed as future work — worth closing here.)

### 3.5 Frontend rendering strategy
- **Default = Server Component** rendering small, pre-shaped payloads. Lists, meters,
  countdown captions, and the Fandom Pulse line need no client JS beyond optional SVG.
- **Mobile = zero-JS SVG** via `src/domain/sparkline.ts` (`lg:hidden`), as already shipped.
- **Heavy charts = desktop-only**, `next/dynamic({ ssr: false })` behind a matchMedia
  loader, exactly like the current Recharts trio — keeps the mobile bundle clean.
- **Crystal Ball** countdown may interpolate the bar's creep client-side from last-known
  velocity for a "live" feel, clearly labelled **estimated**.
- **Resonance Replay** is the only real client-perf unknown → **do a perf spike** (payload
  size + animation lib/canvas) before committing to the bar-chart-race; the chapter-
  annotated story version is safe to build now.

### 3.6 Honesty constraints carried from Phase 1 (truthful-data principle)
- **No realtime language.** Everything is 12h-to-daily resolution; copy reads "as of last
  update" / "over the last 24h," never a ticking live counter or "right now."
- **Predictions show a range**, never a false-precise date; suppressed when velocity is
  not meaningful (plateaued videos get no countdown).
- **NULL-safe engagement.** Hidden likes/comments are excluded from ratios, never zeroed.

### 3.7 Scope additions to flag for Phase 3
- **Channel-level milestones** (Crystal Ball "Road to 100M channel views") require
  `channels.list` ingestion (1 quota unit/call — cheap, but new code + a sweep slot).
- **Resonance Replay bar-chart-race** requires a frontend perf spike; treat as a stretch
  goal separable from the (achievable) chapter-story version.

---

## 4. Net Recommendation Into Phase 3

- **Quick wins (Green, ship on existing rails):** Devotion Index, Now Rising, Fandom Pulse.
- **High-value but needs solving one thing (Yellow):** The Comeback (detector tuning),
  Crystal Ball (channel fetch + prediction honesty).
- **Signature stretch (Yellow→Red):** Resonance Replay — build the chapter story; spike the
  race before committing.

All six share one backend shape and one cache shape, so the marginal cost of each
*additional* feature is small once the first nightly accumulator + snapshot read is in
place. Phase 3 should sequence by **demand × uniqueness**, not by engineering difficulty —
because, with the nightly-rollup pattern, the difficulty gap between them is narrow.

---

## 5. Next Steps

- [ ] **Human review of this document** (you are here) before advancing.
- [ ] **Phase 3 — Prioritization:** score each idea on operational cost × user demand ×
      uniqueness; produce the build roadmap and split into granular GitHub Issues per
      `docs/WORKFLOW_RULES.md`.
- [ ] Carry forward the two flagged scope additions (channel `channels.list` ingestion;
      Resonance Replay perf spike) as explicit Phase 3 decisions.

# Dashboard Ideation — Phase 3: Final Evaluation & Release Roadmap

_Status: roadmap (decision artifact) · Audience: product + engineering + operator · Session date: 2026-06-17_

> **What this is.** The final prioritization of the six concepts from
> [Phase 1](./dashboard_ideation_phase1.md) (free ideation) and
> [Phase 2](./dashboard_ideation_phase2.md) (feasibility). It scores each idea on
> **operational cost × user demand × uniqueness**, sequences them into concrete releases,
> and ships ready-to-file GitHub Issue specs for the immediate next release.
>
> **Baseline.** Current production version is **v1.8.0** (released 2026-06-17). This
> project adheres to **SemVer** and ships via `release/vX.Y.Z` per
> [`docs/WORKFLOW_RULES.md`](../WORKFLOW_RULES.md). All six features are *additive*, so each
> release is a **minor** bump: **v1.9.0 → v1.10.0 → v1.11.0**.

---

## 1. The Discussion

> Participants — **PO** (Product Owner) and **LA** (Lead Architect).

**PO:** Six green-lit ideas, all technically sound. My job is to maximize fandom hype and
daily retention while shipping *something* fast. My gut says lead with **The Comeback** —
"why is everyone watching this 2021 karaoke again??" is the single most viral, most unique
thing on this list. Nobody else can build it.

**LA:** I agree it's the crown jewel — and that's *exactly* why we don't build it first.
Look at Phase 2's through-line: every one of these features reads the same new primitive —
**per-video velocity**, `Δviews / Δt` between the two newest history rows. The Comeback,
Crystal Ball, Now Rising, and Fandom Pulse all sit on top of it. If we build that velocity
primitive *first*, inside the three Green features, then The Comeback inherits it for free.
Leading with the Yellow item means building the foundation *and* the hard detector tuning
in the same release. Leading with Green means the foundation ships de-risked, and The
Comeback becomes a smaller, faster release right after.

**PO:** So doing the "boring" quick wins first literally *accelerates* the crown jewel.

**LA:** Correct. v1.9.0 is really "build the velocity engine, and get three shipped
features for the price of building it." That's the logical sequencing the brief demands:
Green first as the foundation for Yellow.

**PO:** Then let's rank the three Green by hype so the release leads with its strongest
face. **Now Rising** is the headline — "it's blowing up" is how fans literally tweet, and
the baseline-relative z-score keeps it no-shaming so *every* oshi can trend. **Devotion
Index** is the most screenshot-able — the *aisare-do* meter is pure flex material. **Fandom
Pulse** I love, but honestly it's an ambient *brand* piece, not a personal-oshi hook — it
doesn't make a devotee come back daily the way the first two do.

**LA:** Agreed, and Fandom Pulse is the cheapest of the three to add once velocity exists —
it's one aggregate series. So it rides along in v1.9.0 as the homepage ambient hero without
adding real cost. Build cost order: velocity primitive (the real work, once) → Now Rising
(z-score baseline) → Devotion Index (NULL-safe ratios) → Fandom Pulse (one sum). One
release, four deliverables, one new primitive.

**PO:** v1.9.0 locked. Now the Yellow tier — The Comeback and Crystal Ball.

**LA:** Both inherit velocity from v1.9.0, so v1.10.0 is "the smart layer." The Comeback is
a `_comeback.ts` detector with real tuning — dual relative+absolute thresholds, comment-
velocity as a confirming signal, a proper test fixture to drive the false-positive rate
down. Crystal Ball's *per-video* ETA is a linear fit we can ship; but the headline "Road to
100M **channel** views" needs `channels.list` ingestion we don't have yet.

**PO:** How big is that channel-API piece?

**LA:** Small in quota — 1 unit per call, batches of 50 — but it's genuinely new ingestion
code and a sweep slot, per our YouTube rules. I'd **split** it: ship per-video "Road to 1M
views" countdowns in v1.10.0 on existing data, and treat channel-level milestones as a
separate child issue that can land in v1.10.0 *or* slip without blocking the rest.

**PO:** Good — per-video countdown is enough to create the daily-return habit; channel
totals are a bonus. v1.10.0: The Comeback + Crystal Ball (per-video), channel-level as a
detachable child.

**LA:** Which leaves the signature flagship — **Resonance Replay**. The chapter-annotated
story (downsampled line + comment-spike event markers) is achievable and gorgeous. The
smooth bar-chart-race is a real client-perf unknown that needs a spike before we commit.

**PO:** That's the "HoloSphere 2.0" moment — the tear-jerker year-in-review fans replay and
share every time. I want to *market* it as 2.0.

**LA:** Market it however you like, but on the version number I have to be strict: it's
additive, so SemVer-wise it's **v1.11.0**, not 2.0.0 — a major bump means a breaking
change, and there isn't one. Call the *launch* "HoloSphere 2.0 — The Time Machine" in
the announcement; keep `package.json` honest at 1.11.0. And we gate the bar-chart-race on a
**perf spike** as its own first issue; if the spike fails the bundle guardrail, we ship the
chapter story alone and the race becomes a later stretch.

**PO:** Deal. Three releases: v1.9.0 the foundation + quick wins, v1.10.0 the smart layer,
v1.11.0 the flagship. Every release is independently shippable and each makes the next
cheaper. Write the roadmap and cut me the v1.9.0 issues so engineering starts immediately.

---

## 2. Evaluation Matrix — Cost × Demand × Uniqueness

Scores are **1–5**. **Demand** = fandom hype / retention pull. **Uniqueness** = how hard for
any rival fan site to copy (our moat). **Op. Cost** = build effort + ongoing run/maintenance
(higher = more expensive). **Priority = (Demand × Uniqueness) ÷ Cost** — a rough
value-per-effort signal, not gospel.

| Idea | Demand | Uniqueness | Op. Cost | Priority | Feasibility | Notes |
| --- | :---: | :---: | :---: | :---: | :---: | --- |
| **Now Rising** | 5 | 4 | 2 | **10.0** | 🟢 | Headline of the velocity engine; baseline-relative = no-shaming |
| **Devotion Index** | 4 | 3 | 1 | **12.0** | 🟢 | Cheapest build; most screenshot-able (*aisare-do*) |
| **Fandom Pulse** | 3 | 4 | 1 | **12.0** | 🟢 | Ambient brand hero; nearly free once velocity exists |
| **The Comeback** | 5 | 5 | 3 | **8.3** | 🟡 | Highest demand×uniqueness (the moat); cost = detector tuning |
| **Crystal Ball** | 4 | 3 | 3 | **4.0** | 🟡 | Per-video cheap; channel-level needs new `channels.list` ingestion |
| **Resonance Replay** | 5 | 5 | 5 | **5.0** | 🟡/🔴 | Signature flagship; cost = FE perf spike + downsample engine |

**Reading it:** the three 🟢 items are the highest value-per-effort *and* they build the
shared **velocity primitive** every other feature needs — so they are unambiguously first.
The Comeback has the best raw value (25 before cost) and becomes cheap once velocity exists,
so it leads the second wave. Resonance Replay has equal raw value but the highest cost and a
real unknown, so it anchors the flagship release.

---

## 3. Ordered Release Roadmap

### 🟢 v1.9.0 — "The Pulse" (Foundation + Quick Wins)
**Theme:** Build the per-video **velocity primitive** once; ship three features on top of it.
**Ships:** Now Rising · Devotion Index · Fandom Pulse.
**Why first:** Highest value-per-effort, zero new technical risk (Phase 2 §3.1 patterns),
and it lays the foundation (`_velocity.ts`) that every later feature consumes — so building
it first *accelerates* the whole roadmap.
**Foundation delivered:** shared `_velocity.ts` accumulator; new `analytics_snapshots` keys
(`now_rising`, `fandom_pulse`); nightly `revalidateTag(ANALYTICS_TAG)` (closes the
fine-grained-invalidation gap). **No schema migration** beyond seeding snapshot keys.
**Honesty guardrails:** no "ticking" counters or "right now" copy — "over the last 24h" /
"updated twice daily."

### 🟡 v1.10.0 — "The Oracle" (The Smart Layer)
**Theme:** Inference on top of the velocity engine.
**Ships:** The Comeback (anomaly detector) · Crystal Ball (per-video ETA countdowns).
**Why second:** Both inherit velocity from v1.9.0, so the remaining work is the *math* — a
tuned `_comeback.ts` detector (dual relative+absolute thresholds + comment-velocity
confirm) and a `_prediction.ts` linear fit with a confidence band.
**Detachable child:** channel-level "Road to 100M views" requires new `channels.list`
ingestion (1 quota unit/call) — a separate issue that can land here or slip without
blocking per-video countdowns.
**Honesty guardrails:** predictions are **ranges**, suppressed for plateaued videos.

### 🟡/🔴 v1.11.0 — "The Time Machine" (Signature Flagship)
**Theme:** Storytelling — the shareable year-in-review. *(Market the launch as "HoloSphere
2.0 — The Time Machine"; the package version stays **1.11.0** under SemVer — additive, no
breaking change.)*
**Ships:** Resonance Replay — chapter-annotated story (downsampled line + comment-velocity
event markers).
**Gated stretch:** the smooth bar-chart-race ships **only if** a dedicated FE perf spike
clears the bundle guardrail; otherwise it becomes a later stretch and the chapter story
ships alone.
**Why last:** Highest cost and the only real client-perf unknown; depends on the velocity
engine and benefits from event-detection lessons learned in v1.10.0.

**Dependency chain:** `_velocity.ts` (v1.9.0) → comeback/prediction (v1.10.0) → replay
(v1.11.0). Each release is independently shippable; each makes the next cheaper.

---

## 4. Actionable Issue Specs — v1.9.0 "The Pulse"

File these per [`docs/WORKFLOW_RULES.md`](../WORKFLOW_RULES.md): one **parent epic** + five
**children**, each a `feature/*` branch → PR into `develop` with `Closes #…`. Recommended
GitHub **milestone:** `v1.9.0`. Build order follows the dependency: **#1 first**, then #2/#3/#4
in parallel, #5 alongside.

---

### 🧭 EPIC #P — Time-Series Dashboard Wave 1: velocity engine + Now Rising + Devotion Index + Fandom Pulse

> **Type:** Epic / parent · **Milestone:** v1.9.0

**Problem.** Production `video_stats_history` is unlocked but unused beyond the existing
growth charts. Fans think in *momentum* ("it's blowing up"), *love density* (likes/comments
ratios), and *collective energy* — none of which we surface. Phase 1–2 green-lit three
zero-risk features that all sit on one new primitive.

**Scope.** Deliver a shared per-video **velocity** primitive and three features on top:
Now Rising, Devotion Index, Fandom Pulse. Backend follows the nightly-rollup pattern
(`refresh-analytics.ts` + pure `_*.ts` modules); reads are `'use cache'`; heavy-free render.

**Children:** #1 velocity primitive · #2 Now Rising · #3 Devotion Index · #4 Fandom Pulse ·
#5 nightly cache invalidation.

**Out of scope (later waves):** The Comeback, Crystal Ball, Resonance Replay, any
`channels.list` ingestion, any new heavy client chart.

**Acceptance criteria.**
- [ ] All five children merged into `develop` with passing CI (`verify`).
- [ ] Nightly `refresh-analytics.ts` produces `now_rising` + `fandom_pulse` snapshots and
      per-talent devotion data with zero YouTube API calls.
- [ ] No new request-path computation; all reads cached + tagged.
- [ ] No "realtime"/"ticking" copy anywhere (truthful-data principle).

---

### #1 — feat(analytics): shared per-video velocity primitive (`_velocity.ts`)

> **Type:** child · **Part of #P** · **Milestone:** v1.9.0 · **Build first (blocks #2/#4).**

**Problem.** Now Rising, Fandom Pulse (and later Comeback/Crystal Ball) all need the same
calculation: per-video rate-of-change from `video_stats_history`. Build it once, pure and
tested.

**Proposed strategy.**
- New pure module `src/scripts/_velocity.ts` (+ `_velocity.test.ts`), mirroring
  `_terms.ts`/`_associations.ts`.
- Given a video's history rows (newest-first), compute `Δviews/Δt`, `Δlikes/Δt`,
  `Δcomments/Δt` between the two most recent samples, normalized to **per-day**.
- **NULL-safe:** when a like/comment count is NULL on either endpoint, that metric's
  velocity is `null` (never coerce to 0).
- Handle <2 samples (return nulls), equal timestamps (guard divide-by-zero), and counter
  resets (clamp negatives to null/0 per documented choice).
- Wire into `refresh-analytics.ts`'s existing per-video scan (it already LEFT JOINs
  `video_stats`); accumulate velocities without retaining raw history.

**Acceptance criteria.**
- [ ] `_velocity.ts` is pure (no I/O), unit-tested incl. NULL, <2-sample, equal-timestamp,
      and reset edge cases.
- [ ] Consumed by `refresh-analytics.ts`; no request-path use.
- [ ] `biome check` + `vitest` green.

**Test plan.** Unit fixtures for each edge case; verify per-day normalization math; run the
nightly script locally against the restored DB and eyeball sane velocities.

---

### #2 — feat(analytics): "Now Rising" velocity board

> **Type:** child · **Part of #P** · **Milestone:** v1.9.0 · **Depends on #1.**

**Problem.** Surface what's *accelerating now*, ranked **relative to each talent's own
baseline** (no-shaming), not by raw size.

**Proposed strategy.**
- In `refresh-analytics.ts`, accumulate each talent's per-video velocity distribution
  (mean + stddev) and compute a **z-score** per video; emit a curated top-N list to
  `analytics_snapshots` key **`now_rising`** (JSONB: video id, talent, velocity, z-score,
  small sparkline series).
- Add `getNowRising()` to `queries.ts`: `'use cache'` + `cacheLife('hours')` +
  `cacheTag(ANALYTICS_TAG)`.
- UI: ranked list with flame motif + **zero-JS SVG sparkline** (`src/domain/sparkline.ts`);
  desktop and mobile identical (no heavy chart). Copy: "▲ rising over the last 24h."

**Acceptance criteria.**
- [ ] `now_rising` snapshot written nightly; z-score is baseline-relative per talent.
- [ ] Small talents can appear (verified via fixture where a low-view video has high z).
- [ ] Cached read; no request-path computation; no "live counter" copy.
- [ ] Empty/encouraging state when history is sparse.

**Test plan.** Unit-test the z-score/top-N builder; snapshot-test the component; verify the
no-shaming case in a fixture.

---

### #3 — feat(analytics): "Devotion Index" (愛され度) engagement meter

> **Type:** child · **Part of #P** · **Milestone:** v1.9.0 · (Independent of #1 for the static meter.)

**Problem.** Views are vanity; likes/comments are love. Show per-video and per-talent
engagement **density**, with a trend.

**Proposed strategy.**
- `likes/views` (warmth) and `comments/views` (conversation) from `video_stats` for the
  current meter; per-talent aggregate + trend from history (#1's velocity optional for the
  trend arrow).
- **NULL-safe:** exclude hidden likes/comments from the ratio entirely (never divide by or
  coerce to 0).
- Persist per-talent rollup (extend `talent_milestones`-style table **or** a `devotion`
  snapshot key — implementer's call; document choice in PR).
- `getDevotionIndex(talentId)` cached + `talentTag(id)`.
- UI: two distinct textures (soft glow = likes, buzz = comments) + sparkline trend.

**Acceptance criteria.**
- [ ] Ratios are NULL-safe (fixture: hidden likes → meter omits warmth, no crash, no 0%).
- [ ] Per-video and per-talent surfaces render; trend reflects history when present.
- [ ] Cached + tagged read; pure builder unit-tested.

**Test plan.** Unit-test ratio builder incl. NULL/zero-view guards; component snapshot for
both-present, likes-hidden, comments-hidden states.

---

### #4 — feat(analytics): "Fandom Pulse" roster heartbeat

> **Type:** child · **Part of #P** · **Milestone:** v1.9.0 · **Depends on #1.**

**Problem.** A single ambient signal of total fandom activity over time for the homepage.

**Proposed strategy.**
- Because every sweep stamps the roster with the same `captured_at`, bucket by sweep and
  **sum deltas** across all videos → a short series → `analytics_snapshots` key
  **`fandom_pulse`** (bounded window).
- `getFandomPulse()` cached + `cacheTag(ANALYTICS_TAG)`.
- UI: one ambient line/area on the homepage. Copy: "fandom activity — updated twice daily"
  (no "right now").

**Acceptance criteria.**
- [ ] `fandom_pulse` written nightly; output is bounded (windowed), not raw history.
- [ ] Homepage renders the line; mobile gets zero-JS SVG.
- [ ] No "realtime" framing.

**Test plan.** Unit-test the bucket/sum builder; verify window bounding; visual check on
homepage.

---

### #5 — chore(cache): nightly `revalidateTag(ANALYTICS_TAG)` after rollups

> **Type:** child · **Part of #P** · **Milestone:** v1.9.0 · (Can land alongside #1.)

**Problem.** New snapshots otherwise wait out the full `cacheLife('hours')` ISR window
before appearing; Phase 2 flagged fine-grained metrics-sweep invalidation as an open gap.

**Proposed strategy.** After `refresh-analytics.ts` finishes its UPSERTs, trigger
`revalidateTag(ANALYTICS_TAG)` (via the app's revalidation entry point) so fresh rollups
surface promptly. Confirm the mechanism works from the GitHub Actions context (script vs.
route-handler revalidation — document the chosen path).

**Acceptance criteria.**
- [ ] Nightly job invalidates `ANALYTICS_TAG` after writing rollups.
- [ ] Dashboards reflect the new data on the next request post-job, not after the full ISR
      window.
- [ ] No accidental over-invalidation of unrelated tags.

**Test plan.** Trigger the job in a non-prod context; confirm a cached dashboard read
returns updated data immediately after the run.

---

## 5. Risks & Decisions Carried Forward

- **Truthful-data is a hard gate, not a polish item.** No "ticking"/"right now" copy;
  predictions are ranges (enforced from v1.10.0); ratios are NULL-safe (from v1.9.0).
- **`channels.list` ingestion** (for Crystal Ball channel milestones) is a v1.10.0
  *detachable child* — decide go/no-go when scoping that release.
- **Resonance Replay bar-chart-race** is gated on a v1.11.0 FE perf spike; chapter story
  ships regardless.
- **Materialized views remain off the table** (Phase 2 DBA call); stay on the rollup-table
  + nightly-script pattern.
- **Marketing vs. SemVer:** the v1.11.0 launch may be *branded* "HoloSphere 2.0"; the
  package version stays 1.11.0 unless a breaking change appears.

---

## 6. Next Steps

- [ ] **Operator approval to create the v1.9.0 GitHub Issues** (1 epic + 5 children) and the
      `v1.9.0` milestone — *pending your go-ahead* (see report).
- [ ] On approval: `gh issue create` each spec, link children to the epic (`Part of #…`),
      then begin with **#1 `_velocity.ts`** on a `feature/*` branch off `develop`.
- [ ] Scope v1.10.0 ("The Oracle") after v1.9.0 merges; revisit `channels.list` go/no-go.
- [ ] Schedule the v1.11.0 Resonance Replay FE perf spike before committing the race.

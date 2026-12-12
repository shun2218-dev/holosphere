# HoloSphere — YouTube Analytics Data Pipeline Spec

_Status: normative spec (design only) · Audience: contributors (human + AI agents) · Last updated: 2026-06-13 · Tracks: [#55](https://github.com/shun2218-dev/holosphere/issues/55)_

This document specifies the **data requirements and schema plan** for the YouTube
Analytics Data Pipeline. It is the agreed output of a multi-persona brainstorm
(UX Researcher / Data Engineer / UI Designer) over the operator's four seed ideas
plus two panel additions.

> **Scope.** This is a *specification*. It introduces **no application code and no
> Drizzle migrations** — every SQL/Drizzle snippet below is **illustrative** and
> marks the shape a follow-up child issue will implement. Implementation is split
> into phased child issues (see §7), each `Part of #55`.

It is governed by — and must not contradict — two normative documents:

- [`docs/YOUTUBE_API_RULES.md`](./YOUTUBE_API_RULES.md) — quota & endpoint rules
  (`videos.list` only, batch ≤50, **never `search.list`**, off the request path).
- [`docs/ARCHITECTURE.md`](./ARCHITECTURE.md) §6 — the `video_stats` baseline and
  the scheduled job architecture, and §3 (never derive over the whole dataset
  on render).

It serves the personas in [`docs/UX_STRATEGY.md`](./UX_STRATEGY.md): **A — Oshi
Devotee** (mobile, single oshi, celebratory "trophy case") and **B — Fandom
Explorer** (desktop, macro trends, shareable findings).

Contents:

1. [Design principles (inherited)](#1-design-principles-inherited)
2. [Metric catalogue](#2-metric-catalogue)
3. [Derived-metric definitions](#3-derived-metric-definitions)
4. [Drizzle schema additions](#4-drizzle-schema-additions)
5. [GitHub Actions cron strategy](#5-github-actions-cron-strategy)
6. [Quota & storage budget](#6-quota--storage-budget)
7. [Phasing & child issues](#7-phasing--child-issues)
8. [Risks & open questions](#8-risks--open-questions)

---

## 1. Design principles (inherited)

The brainstorm converged on five principles that constrain every decision below.

1. **Never on the request path.** All external fetching **and** all whole-dataset
   derivation run in scheduled jobs: on GitHub Actions, or on AWS for each job that has
   been moved there ([`AWS_SCHEDULED_JOBS.md`](./AWS_SCHEDULED_JOBS.md)). Pages read the DB only (via the `use cache`
   layer). Per-talent derivations that are cheap and scoped may run inside the
   per-talent scoped cache (`getTalentPageData`, `ARCHITECTURE.md` §4.1); anything
   cross-talent or whole-dataset is **precomputed by a job**.
2. **Quota is a non-issue; storage is the real budget.** `videos.list` is 1 unit per
   50 ids, so the whole roster costs ~200 units/sweep against a 10,000/day ceiling
   (§6). The cost we actively design against is **DB row growth** from time-series —
   controlled by *delta-on-change* appends and a separate history table.
3. **Respect the oshi.** Lead with **normalized rates** (engagement density) and
   **celebratory milestones**, not raw-count leaderboards that shame smaller talents.
4. **Truthful data.** Persist and surface `fetched_at` ("data as of …"); present macro
   findings as **associations, never causation**.
5. **Reuse, don't reinvent.** Extend [`src/ingestion/youtube.ts`](../src/ingestion/youtube.ts)
   + [`src/ingestion/retry.ts`](../src/ingestion/retry.ts); reuse the NFKC tag
   normalization approach (`src/scripts/normalize-tags.ts`); mirror
   [`catchup-sweep.yml`](../.github/workflows/catchup-sweep.yml) for the cron shape.

---

## 2. Metric catalogue

### 2.1 Fetched (raw) metrics — the only thing we call the API for

One endpoint, `videos.list?part=statistics`, batched ≤50 ids/call (1 quota unit).
We already hold every video id in `streams.id`, so **no discovery call is ever
needed** (no `search.list`, no RSS for metrics).

| Field (API `statistics`) | Stored as | Nullable? | Notes |
| --- | --- | --- | --- |
| `viewCount` | `view_count bigint` | rarely null | can exceed 2³¹ → **`bigint`**, not `integer` |
| `likeCount` | `like_count bigint` | **yes** | uploader can hide → absent from response |
| `commentCount` | `comment_count bigint` | **yes** | comments can be disabled → absent |
| `favoriteCount` | — | n/a | always `0` on modern API → **not stored** |
| (request time) | `fetched_at timestamptz` | no | provenance + "data as of" + freshness |

> Reconcile **by id**, not by position: a requested id that no longer exists is simply
> omitted from `items` (per `YOUTUBE_API_RULES.md` §3.1). Treat hideable counts as
> nullable everywhere downstream — never assume presence.

### 2.2 Derived metrics — computed, never fetched (0 quota)

| Metric | Serves | Where computed | Phase |
| --- | --- | --- | --- |
| **Engagement Density** | A, B | scoped cache (per-talent), no storage | 1 |
| **View Velocity** (growth/day) | B | from `video_stats_history` | 2 |
| **Collaboration Synergy** (per-talent) | A, B | scoped cache (per-talent) | 2 |
| **Title-term frequencies** | A, B | ~~nightly job → `talent_terms`~~ retired (#394) | 1–2 |
| **Milestones / personal bests** | A, B | nightly job → `talent_milestones` | 2 |
| **Collaboration Synergy** (pairwise) | B | nightly job → aggregates | 3 |
| **Curated macro associations** | B | nightly job → snapshot | 3 |

Formulas in §3.

---

## 3. Derived-metric definitions

All formulas must be **null-safe** (hidden counts) and **zero-safe** (no stream has
0 views in practice, but never assume it). A metric whose inputs are null is itself
**null** (render as "—"), never `0` — `0` is a real value and would lie.

### 3.1 Engagement Density (Phase 1)

A size-independent "audience quality" ratio — the core of "respect the oshi."

```
engagementDensity(stream) =
  (likeCount + commentCount) / viewCount      when viewCount > 0 and both counts present
  null                                        otherwise
```

- **Per-talent aggregate:** sum likes+comments over the talent's hosted streams that
  *have* both counts, divided by their summed views (a weighted mean, not a mean of
  ratios — large streams shouldn't be drowned by tiny ones). Streams missing either
  count are excluded from both numerator and denominator, not coerced to 0.
- **Computed inside `getTalentPageData(talentId)`** by joining `video_stats` to the
  talent's hosted streams — **no new storage**, no whole-table scan.
- **UX framing:** present as a rate/gauge, never a cross-talent ranking by default.

### 3.2 View Velocity (Phase 2 — needs time-series)

```
viewVelocity(video, window) =
  (view_count[t] - view_count[t-window]) / days(window)
```

Drives "trending this week / what changed" (UX P2) and growth sparklines. Computed
from `video_stats_history` (§4.2); for finished VTuber streams it trends toward 0 as
views plateau — which is itself the signal that a stream has "settled."

### 3.3 Collaboration Synergy (Phase 2 per-talent → Phase 3 pairwise)

**Per-talent (Phase 2, scoped):** does this talent's collab work outperform their
own solo baseline?

```
synergy(talent) = avgDensity(collab streams of talent) / avgDensity(solo streams of talent)
  // null if either side has no qualifying streams
```

`kind` ('solo' | 'collab') already exists on `streams`, so this is computable inside
the per-talent scoped cache. **Framing guardrail:** a value < 1 must read neutrally
("solo-leaning"), never as failure.

**Pairwise (Phase 3, precomputed):** for a collaborating pair (X, Y), compare the
shared streams' density to each member's solo baseline. This is **cross-talent** →
precomputed by the nightly job into an aggregates snapshot and surfaced as
collaboration-graph edge weight (Persona B). Guard against tiny-sample noise (require
a minimum shared-stream count before publishing a pair's synergy).

### 3.4 Title-term frequencies (Phase 1–2)

> **Retired (#394).** The word cloud that read `talent_terms` was removed in #388, and the
> nightly job no longer builds the table. This section records the original design. The
> table stays until a later release drops it (expand → contract, `WORKFLOW_RULES.md` §3.5).

Zero API cost — titles are already in `streams.title`. The hard part is **multi-language
segmentation** (EN / ID / JA roster).

**Pipeline (in a nightly job, never on render):**

1. **Normalize** — NFKC (reuse the tag pipeline's approach, e.g. `マイクラ` folding),
   lowercase Latin, strip URLs, `#hashtags`, `【bracket】` segments, emoji, and kaomoji.
2. **Segment** — use the zero-dependency **`Intl.Segmenter`** (built into V8/Node):
   - Detect script per run of text via Unicode ranges; CJK runs → segment with
     `new Intl.Segmenter('ja', { granularity: 'word' })` (dictionary-based, handles
     spaceless Japanese); Latin runs (EN/ID) → segment on word boundaries.
   - **No heavy NLP dependency** (kuromoji/MeCab) — `Intl.Segmenter` quality is
     "good enough for a word cloud," and the trade-off is documented (§8).
3. **Filter** — drop stopwords (curated **EN + ID + JA** lists), pure numbers/dates,
   single characters, and stream boilerplate ("配信", "歌枠", etc.). Game/title terms
   that overlap canonical tags are *kept* (tags and themes serve different views).
4. **Aggregate** — top-N terms (~50) per talent with their counts and detected `lang`.

Output → `talent_terms` (§4.3). The **animated bubble/word-cloud visualization is a
separate frontend epic** (not this pipeline); it consumes `talent_terms` and must ship
a table fallback, respect `prefers-reduced-motion`, and degrade on mobile (Persona A).

### 3.5 Milestones / personal bests (Phase 2)

Celebratory, never comparative. Examples: "100th Minecraft stream," "most-viewed
stream ever," "fastest to 1M views" (from velocity). A nightly job scans counts +
history deltas into `talent_milestones` (§4.4). Zero API.

### 3.6 Curated macro associations (Phase 3 — Idea 4, reframed)

**Deliberately not an open correlation matrix.** An all-pairs correlation over many
derived variables invites spurious correlations (multiple-comparisons) and implies
causation we can't support. Instead, a **small curated set** of pre-chosen, defensible
associations, recomputed nightly into a compact snapshot (§4.5) and presented as
*associations* with a drill-in to talents:

- tag/game → median engagement density,
- stream duration bucket → median views,
- collaboration size (participant count) → median density,
- day-of-week / hour → activity volume.

Each is an aggregate the whole-dataset job can compute once; none runs on render.

---

## 4. Drizzle schema additions

New tables only — **no changes to `talents` / `streams` / `stream_participants`**
(keeps the hot `getStreams()` read lean, per `ARCHITECTURE.md` §6.2). Snippets are
**illustrative**; the implementing child issue authors the real Drizzle schema +
migration (`db:generate` → `db:migrate`).

### 4.1 `video_stats` — latest snapshot (Phase 1)

Exactly the §6.2 baseline. One row per video; UPSERT on `video_id` → idempotent. This
stays a **single-row-per-video** lookup so the dashboard's "current numbers" read is cheap.

```ts
// illustrative
export const videoStats = pgTable('video_stats', {
  videoId: text('video_id').primaryKey()
    .references(() => streams.id, { onDelete: 'cascade' }),
  viewCount: bigint('view_count', { mode: 'number' }),       // nullable
  likeCount: bigint('like_count', { mode: 'number' }),       // nullable — hideable
  commentCount: bigint('comment_count', { mode: 'number' }), // nullable — disableable
  fetchedAt: timestamp('fetched_at', { withTimezone: true, mode: 'date' })
    .notNull().defaultNow(),
});
```

> `bigint` (not `integer`) — `viewCount` can exceed 2³¹. With `{ mode: 'number' }`,
> verify values stay < `Number.MAX_SAFE_INTEGER` (they do for view counts); use
> `mode: 'bigint'` if any column could ever exceed it.

### 4.2 `video_stats_history` — append-only time-series (Phase 2)

**Separate** from `video_stats` so the hot latest-read above never pays for history
growth. Composite PK `(video_id, captured_at)`, append-only.

```ts
// illustrative
export const videoStatsHistory = pgTable('video_stats_history', {
  videoId: text('video_id').notNull()
    .references(() => streams.id, { onDelete: 'cascade' }),
  capturedAt: timestamp('captured_at', { withTimezone: true, mode: 'date' }).notNull(),
  viewCount: bigint('view_count', { mode: 'number' }),
  likeCount: bigint('like_count', { mode: 'number' }),
  commentCount: bigint('comment_count', { mode: 'number' }),
}, (t) => [
  primaryKey({ columns: [t.videoId, t.capturedAt] }),
  index('video_stats_history_video_idx').on(t.videoId, t.capturedAt),
]);
```

- **Delta-on-change:** the job appends a row **only when a count differs** from the
  latest snapshot for that video. VTuber streams plateau quickly after airing, so
  finished streams stop generating rows almost immediately — this is the primary lever
  that keeps the table bounded (§6.2).
- **Retention (future, additive):** if growth ever bites, downsample rows older than
  ~30 days to daily granularity. Not needed at launch.

### 4.3 `talent_terms` — title-term frequencies (Phase 1–2)

> **Retired (#394)** — no longer written or read; see §3.4.

```ts
// illustrative
export const talentTerms = pgTable('talent_terms', {
  talentId: text('talent_id').notNull()
    .references(() => talents.id, { onDelete: 'cascade' }),
  term: text('term').notNull(),          // NFKC-normalized
  lang: text('lang').notNull(),          // 'ja' | 'en' | 'id' | 'other'
  count: integer('count').notNull(),
}, (t) => [
  primaryKey({ columns: [t.talentId, t.term] }),
  index('talent_terms_talent_idx').on(t.talentId),
]);
```

Rebuilt per talent each run (delete-then-insert within a transaction, or UPSERT with a
stale-row sweep). Small: top-~50 terms × roster.

### 4.4 `talent_milestones` — celebratory achievements (Phase 2)

```ts
// illustrative
export const talentMilestones = pgTable('talent_milestones', {
  talentId: text('talent_id').notNull()
    .references(() => talents.id, { onDelete: 'cascade' }),
  kind: text('kind').notNull(),                 // 'nth_game_stream' | 'max_views' | …
  label: text('label').notNull(),               // "100th Minecraft stream"
  streamId: text('stream_id').references(() => streams.id, { onDelete: 'set null' }),
  value: bigint('value', { mode: 'number' }),    // e.g. the view count / the N
  achievedAt: timestamp('achieved_at', { withTimezone: true, mode: 'date' }),
  computedAt: timestamp('computed_at', { withTimezone: true, mode: 'date' })
    .notNull().defaultNow(),
}, (t) => [
  primaryKey({ columns: [t.talentId, t.kind] }),  // one current row per kind per talent
  index('talent_milestones_talent_idx').on(t.talentId),
]);
```

### 4.5 `analytics_snapshots` — curated macro aggregates (Phase 3)

Curated associations (§3.6) + pairwise synergy are heterogeneous, low-row, read-whole.
Store as keyed JSONB snapshots rather than many bespoke tables:

```ts
// illustrative
export const analyticsSnapshots = pgTable('analytics_snapshots', {
  key: text('key').primaryKey(),         // 'tag_engagement' | 'pair_synergy' | …
  payload: jsonb('payload').notNull(),   // the precomputed aggregate
  computedAt: timestamp('computed_at', { withTimezone: true, mode: 'date' })
    .notNull().defaultNow(),
});
```

### 4.6 What is intentionally **not** stored

- **Per-talent ratios** (engagement density, per-talent synergy) — computed inside the
  per-talent scoped cache from `video_stats`, so they never go stale against a snapshot
  and add no storage.
- **No new columns on `streams`** — metrics live in their own tables on their own
  cadence; `getStreams()` stays lean.

### 4.7 Cache coherence

After a metrics sweep, the dashboard picks up new values on the next `cacheLife('hours')`
revalidation. For immediacy, the job may hit a revalidate hook reusing the existing
`STREAMS_TAG` / `talentTag(id)` invalidation (`src/db/tags.ts`, `ARCHITECTURE.md` §4.4).
Add the new tables to the relevant `cacheTag(...)` sets when the read layer is wired.

---

## 5. GitHub Actions cron strategy

> **Update (#322).** Both jobs now run on AWS, with the same scripts and times: metrics
> since 2026-12-02 01:23 JST and analytics since 13:24 JST that day. Their GitHub
> workflows are disabled and stay as a fallback. See
> [`AWS_SCHEDULED_JOBS.md`](./AWS_SCHEDULED_JOBS.md). The rest of this section describes
> the GitHub setup.

Two jobs, both **script-driven (Option B** from `ARCHITECTURE.md` §6.3) — runs in the
Actions Node runner with no serverless time limit, mirroring
[`catchup-sweep.yml`](../.github/workflows/catchup-sweep.yml). Both reuse
`src/ingestion/youtube.ts` (+ a new `fetchVideoStats(ids, key)` helper) and
`src/ingestion/retry.ts`.

### 5.1 `refresh-metrics.yml` — the metrics sweep (Phase 1)

| Property | Value |
| --- | --- |
| Schedule | `cron: '0 */12 * * *'` (every 12h) + `workflow_dispatch` |
| Step | `npx tsx src/scripts/refresh-metrics.ts` |
| API | `videos.list?part=statistics`, **batch ≤50 ids/call** (1 unit) |
| Write | UPSERT `video_stats`; (Phase 2) append `video_stats_history` on delta |
| Idempotent | Yes — UPSERT keyed on `video_id`; safe to overlap/re-run |
| Concurrency | `group: refresh-metrics`, `cancel-in-progress: false` |
| Alerts | fail on `MAX_QUOTA_EXHAUSTED` (any hard 429), `MAX_DB_FAILED`, `MAX_HTTP_FAILED` |

```
src/scripts/refresh-metrics.ts
  1. SELECT id FROM streams                         (all ids — already in DB)
  2. chunk(ids, 50)
  3. for each batch: fetchVideoStats(batch, key)    videos.list?part=statistics  (1 unit)
  4. UPSERT video_stats (view/like/comment + fetched_at)
  5. (Phase 2) append video_stats_history WHERE any count changed vs latest
```

### 5.2 `refresh-analytics.yml` — derived aggregates (Phase 1 terms → 2 → 3)

**Zero YouTube API calls** — reads the DB only. Runs *after* the metrics sweep so it
sees fresh counts.

| Property | Value |
| --- | --- |
| Schedule | `cron: '30 0 * * *'` (nightly at 00:30 — 30 min after the 00:00 metrics sweep, so it reads fresh counts) + `workflow_dispatch` |
| Step | `npx tsx src/scripts/refresh-analytics.ts` |
| Work | (P2) milestones → `talent_milestones`; (P3) macro associations + pairwise synergy → `analytics_snapshots` |
| API | **none** (titles + metrics already in DB) |
| Concurrency | `group: refresh-analytics`, `cancel-in-progress: false` |

> **Batching approach restated:** the *only* API caller is the metrics sweep, and it
> batches strictly to ≤50 ids/`videos.list` call (1 unit). The analytics job does no
> external I/O at all. There is never a per-id API loop.

### 5.3 Default-branch caveat

Scheduled workflows only fire from the repository's **default branch**. The metrics
roster tracks `main` (the production branch — see [[holosphere-branch-layout]]), so a
new workflow file does not begin firing until it reaches `main` via a release. The
weekly `catchup-sweep.yml` liveness check already guards a silently-stale scheduler.

### 5.4 Secrets

| Secret | Used by | Purpose |
| --- | --- | --- |
| `YOUTUBE_API_KEY` | `refresh-metrics` | `videos.list?part=statistics` |
| `PROD_POSTGRES_URL` | both jobs | direct UPSERT into Neon (exported as `POSTGRES_URL`) |

The analytics job needs only `PROD_POSTGRES_URL` (no YouTube key).

---

## 6. Quota & storage budget

### 6.1 Quota (well under the 10,000 units/day ceiling)

Let **N** = total videos in `streams`. `videos.list` is **1 unit per ≤50 ids**, so a
full sweep costs `ceil(N / 50)` units.

| Roster size N | Units/sweep | Sweeps/day (every 12h) | Units/day | % of 10k quota |
| --- | --- | --- | --- | --- |
| 2,000 | 40 | 2 | 80 | 0.8% |
| 10,000 | 200 | 2 | 400 | 4% |
| 90,000 | 1,800 | 2 | 3,600 | 36% |
| 96,830 (measured 2026-12-02) | 1,937 | 2 | 3,874 | 39% |

Even the measured 96,830-stream roster at 12h fits comfortably (the channel pass adds 2 units a sweep, so 1,939 a run and 3,878 a day). The analytics job adds **0
units**. Quota is not the binding constraint; the cadence is set to fit the GitHub
**Free** Actions-minute budget (the sweep runs ~5 min with bounded concurrency).

### 6.2 Storage (the budget we actually manage)

- `video_stats`: **1 row/video** (≈ N rows). Trivial.
- `video_stats_history`: bounded by **delta-on-change**. A naive append of N=10k × 4/day
  ≈ 14.6M rows/yr; with delta-on-change, finished streams (the vast majority) stop
  appending within days of airing, so steady-state growth tracks only *active* streams.
  If it ever bites, downsample > 30-day-old rows to daily (additive, §4.2).
- `talent_terms`: top-~50 terms × roster ≈ low thousands of rows. Negligible.
- `talent_milestones`: one row per (talent, kind). Negligible.
- `analytics_snapshots`: a handful of JSONB rows. Negligible.

---

## 7. Phasing & child issues

Each phase ships as its own granular branch/PR referencing `Part of #55`
(per `WORKFLOW_RULES.md` §1.3). The data-pipeline issues are separate from the
**frontend visualization** issues that consume these tables.

| Phase | Child issue (data) | Delivers | Schema |
| --- | --- | --- | --- |
| **1** | Metrics snapshot pipeline | `refresh-metrics.yml` + script; Engagement Density (scoped); "data as of" | `video_stats` |
| **1–2** | Title-term extraction | `refresh-analytics.yml` (terms); `Intl.Segmenter` + NFKC + EN/ID/JA stopwords | `talent_terms` |
| **2** | Metrics time-series | delta-on-change history; View Velocity; per-talent synergy | `video_stats_history` |
| **2** | Milestone detection | nightly milestone scan | `talent_milestones` |
| **3** | Macro analytics | curated associations; pairwise synergy | `analytics_snapshots` |

**Separate frontend epics (consume, do not produce, the above):** animated word-cloud
viz, trend-over-time charts, compare-two-talents, "trending this week," milestone stat
cards / OG images (the UX-strategy §5 backlog).

---

## 8. Risks & open questions

| # | Risk / question | Disposition |
| --- | --- | --- |
| R1 | **JA word-segmentation quality** with zero-dep `Intl.Segmenter` | Accepted trade-off for a word cloud; revisit only if term quality proves poor. No heavy NLP dep. |
| R2 | **Time-series row growth** | Mitigated by delta-on-change + separate history table; downsampling held in reserve. |
| R3 | **`bigint` vs JS number** | `{ mode: 'number' }` is safe for view counts (< 2⁵³); switch to `mode: 'bigint'` if a column could ever exceed `MAX_SAFE_INTEGER`. |
| R4 | **Ranking-shaming smaller talents** | Lead with normalized rates + celebratory milestones; raw-count ranking is opt-in, not default. |
| R5 | **Spurious correlation / implied causation** (Idea 4) | Reframed to a curated, pre-chosen association set; presented as associations, never causation. |
| R6 | **Stopword/boilerplate curation** for 3 languages | Start with conservative curated lists; iterate from observed `talent_terms` output. |
| Q1 | Exact milestone kinds to ship in Phase 2 | Decide in the milestone child issue; "most-viewed" + "Nth game stream" are the safe first two. |
| Q2 | Revalidate-on-write vs rely on `cacheLife` window | Default to `cacheLife`; add a `talentTag` revalidate hook only if freshness lag is felt. |

---

## Appendix — checklist for the implementing child issues

- [ ] Is all fetching + whole-dataset derivation in a scheduled job on GitHub Actions or AWS (never on render)?
- [ ] `videos.list` only, batched ≤50, **no `search.list`** (`YOUTUBE_API_RULES.md` §1)?
- [ ] Writes are idempotent UPSERTs keyed on the YouTube id?
- [ ] Hideable counts (`likeCount`, `commentCount`) nullable; derived metrics null-safe & zero-safe?
- [ ] Reused `src/ingestion/youtube.ts` + `retry.ts` (no second YouTube client)?
- [ ] Per-talent ratios computed in the scoped cache (no storage); only cross-talent aggregates persisted?
- [ ] Quota + storage estimated and shown to be under budget (§6)?
- [ ] New tables wired into the relevant `cacheTag(...)` sets (`src/db/tags.ts`)?

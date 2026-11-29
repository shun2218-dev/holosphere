# HoloSphere — Frontend UI & Visualization Spec

_Status: normative spec (design only) · Audience: contributors (human + AI agents) · Last updated: 2026-11-29 · Tracks: [#75](https://github.com/shun2218-dev/holosphere/issues/75)_

This document specifies **how the analytics data shipped by the data pipeline epic
([#55](https://github.com/shun2218-dev/holosphere/issues/55), released in v1.5.0) is
presented to users.** The data now accumulates in `video_stats_history`, `talent_terms`,
`talent_milestones`, and `analytics_snapshots`; this spec defines the components that turn
those tables into the two persona experiences in [`docs/UX_STRATEGY.md`](./UX_STRATEGY.md).

> **Status (v1.20.0).** The components in §3 have shipped, and #75 is closed. §1–§5 have
> been updated for the current URLs and data sources. §6–§8 record the original plan.
>
> **Original scope.** This is a *specification*. It introduces **no application code, no components,
> and no API routes** — every snippet below is **illustrative** and marks the shape a
> follow-up child issue will implement. Implementation is split into phased child issues
> (see §6), each `Part of #75`.

It is governed by — and must not contradict — these normative documents:

- [`docs/UX_STRATEGY.md`](./UX_STRATEGY.md) — the two personas, journey map, and the
  "respect the oshi" design principles.
- [`docs/YOUTUBE_ANALYTICS_SPEC.md`](./YOUTUBE_ANALYTICS_SPEC.md) — the data contracts this
  UI consumes (it explicitly carves the consuming visualizations out as "separate frontend
  epics", §7), and the **no-shaming / no-ranking** guardrail (principle 3 / R4).
- [`docs/ARCHITECTURE.md`](./ARCHITECTURE.md) §3–4 — never derive over the whole dataset on
  render; use the per-talent scoped cache.
- [`docs/visualizations.md`](./visualizations.md) — the existing **pure `src/domain/`
  builder + thin component** pattern every new visualization extends.
- [`docs/OOUI_MODEL.md`](./OOUI_MODEL.md) — the **object model and view matrix**: which
  objects exist, which views each gets, and the naming every component follows.

Contents:

1. [Design principles (inherited)](#1-design-principles-inherited)
2. [Target audiences](#2-target-audiences)
3. [Component → data mapping](#3-component--data-mapping)
4. [Technical stack](#4-technical-stack)
5. [Read-layer plan](#5-read-layer-plan)
6. [Phasing & child issues](#6-phasing--child-issues)
7. [Risks & open questions](#7-risks--open-questions)
8. [Acceptance checklist](#8-acceptance-checklist)

---

## 1. Design principles (inherited)

Every UI decision below is constrained by five principles carried over from the UX and
analytics specs. They are not negotiable; a component that violates one is wrong.

1. **No shaming, no ranking.** Lead with **normalized rates** (engagement density) and
   **celebratory milestones**, never raw-count cross-talent leaderboards by default
   (`UX_STRATEGY.md` §1, `YOUTUBE_ANALYTICS_SPEC.md` principle 3 / R4). A talent is measured
   against **their own history**, never against another talent. Any cross-talent raw-count
   view is **opt-in**, never the default surface. Macro figures are framed as
   **associations, never causation** (R5).
2. **Glanceable first, deep on demand.** Lead with one clear insight; let curious users
   drill down. Most sessions are short and mobile (Persona A).
3. **Truthful data.** Always surface provenance — `fetched_at` (`video_stats`) or
   `computed_at` (`analytics_snapshots`) as **"data as of …"**. Never imply real-time
   precision we don't have. A metric whose inputs are null renders as **"—"**, never `0`
   (`0` is a real value that would lie — `YOUTUBE_ANALYTICS_SPEC.md` §3).
4. **Discovery through connection.** Every chart offers a path to "who else?" / "what
   next?" — consistent **drill-in to a talent** from every Persona B view.
5. **Reuse, don't reinvent.** Aggregation + geometry live in pure, framework-free
   `src/domain/` builders (unit-testable); components only render their output
   (`docs/visualizations.md`). Reads go through the `use cache` layer in `src/db/queries.ts`;
   **never fetch or derive whole-dataset on the request path** (`ARCHITECTURE.md` §3).

### 1.1 A talent's colours

The talent page and its music view use the talent's own colours; every other page
uses the site's. Only the colours change, never the type, layout or logo.

- `talentTheme` works them out, and `TalentTheme` applies them to the whole
  document, including the nav. Its `<style>` is off while Next keeps the page
  hidden, including when a page first loads hidden because someone has left it. Components use the `accent` / `page` tokens, never a fixed hex or
  the raw talent colour for text. For a transparent tint, use `color-mix`, not a
  hex alpha suffix.
- Text needs at least 4.5:1 over a pure white picture, on the page and on 5% white
  cards. `Backdrop.test.tsx` checks every registered colour and a grid of others.
- Accent text isn't readable on lighter surfaces such as `bg-inset` chips. Use
  `ink` or `muted` there, including on hover.
- The direction section compares a talent only with their own past, shows years
  with fewer than 10 videos as gaps, and ends at the newest year with at least 10.
  Later years aren't shown; with no such year, the section is hidden. The date of
  the last shown year's newest video is right under the heading, and 0% is a ring,
  never a bar.
- Its heading never says that Shorts or "other" are at their highest: tags miss many
  Shorts, and "other" mixes unrelated kinds. It says nothing about a highest share
  while there is a later year that isn't shown.
- On the music view, "Clear all filters" shows whenever the URL filters the videos,
  even without a chip for it (`?branch=`). It keeps the search text.
- `Badge` colours come from its `tone`, never from `className`: `cn` can't settle
  two colours.

---

## 2. Target audiences

Full detail in [`docs/UX_STRATEGY.md`](./UX_STRATEGY.md) §2–3; the recap that drives this spec:

### Persona A — "The Oshi Devotee" (mobile, single-talent focus)

- **Context:** mobile-first, low patience for slow loads, deep on **1–3 talents**.
- **Goal:** "Show me everything about *my* oshi" — how much they stream, favourite themes,
  collaborators, milestones, growth.
- **Primary surface:** the **Talent Detail** page (`/[lang]/talents/[talentId]`).
- **"Wow" moment:** the page loads instantly and feels like a **personalized trophy case**.
- **What this demands of the UI:** fast (scoped cache), localized (EN/JA), celebratory,
  glanceable, and **light on the wire** — no heavy chart-library JS shipped to mobile.

### Persona B — "The Fandom Explorer / Clip Curator" (desktop, macro focus)

- **Context:** desktop-first, multi-tab, comfortable with charts and filtering; broad across
  generations/branches.
- **Goal:** "Show me the shape of the whole fandom" — trends, the activity rhythm, which
  games/themes drive engagement, and the interesting connections.
- **Primary surface:** the **activity view** (`/[lang]/talents?view=activity`) and the
  **tag overview** (`/[lang]/tags`), then **drill into** Talent Detail.
- **"Wow" moment:** spots a surprising association or rising trend, drills into a talent,
  finds a stat worth sharing.
- **What this demands of the UI:** rich cross-talent **associations** (not rankings),
  **trend-over-time**, consistent **drill-in**, and **deep-linkable/shareable** views.

---

## 3. Component → data mapping

Each component below names the **exact table / payload type it consumes** (defined in
[`src/db/schema.ts`](../src/db/schema.ts) and the pure builders in
[`src/scripts/_associations.ts`](../src/scripts/_associations.ts) /
[`src/scripts/_milestones.ts`](../src/scripts/_milestones.ts)), the **persona/surface** it
serves, the **rendering approach** (see §4 for the hybrid-charting rationale), and the
**guardrails** it must honour.

> **Pattern (mandatory).** Every visualization follows `docs/visualizations.md`:
> pure aggregation/geometry in `src/domain/`, a thin component that renders the output and
> owns only interaction state. The server page reads via `src/db/queries.ts` and passes
> **pre-aggregated, serializable** props (never raw rows — the lean-payload discipline from
> the CHANGELOG 1.0.1 26 MB → <1 MB fix).

### 3.1 Trophy Case — Persona A

| Field | Value |
| --- | --- |
| **Serves** | Persona A · Talent Detail (`/[lang]/talents/[talentId]`) |
| **Consumes** | `talent_milestones` — `kind`, `label`, `streamId`, `value`, `achievedAt`, `computedAt` |
| **Kinds shipped** | `most_viewed_stream`, `nth_game_stream` (the "safe first two", `_milestones.ts`) |
| **Render** | Custom markup + Tailwind (card grid of "trophies"); framer-motion entrance (Phase 4) |
| **Drill-in** | Each milestone links to its achieving stream (`streamId`, nullable → no link) |

A grid of celebratory cards — e.g. "🏆 Most-viewed stream ever — 1.2M views" and "🎮 100th
Minecraft stream". Reads pre-localized `label` from the row; `value` formats per `kind`
(view count vs the N). **Guardrails:** celebratory only — **never** "ranked #N among
talents"; a talent with no qualifying milestone shows an encouraging empty state ("more to
come"), never a zero or a deficit. Surface `computedAt` as "data as of".

### 3.2 Word Cloud / favourite themes — Persona A

| Field | Value |
| --- | --- |
| **Serves** | Persona A · Talent Detail |
| **Consumes** | `talent_terms` — `term`, `lang` (`'ja' \| 'en' \| 'id' \| 'other'`), `count` (top ~50) |
| **Builder** | New pure `src/domain/talent/word-cloud.ts` — `buildWordCloudLayout(terms, options)` (size scale + collision-free placement, deterministic, no time/random — mirrors `computeOrbitalLayout`) |
| **Render** | Custom SVG (consistent with existing viz; no chart-library dependency) |
| **a11y** | **Table fallback** (term + count), keyboard-focusable terms, `prefers-reduced-motion` honoured, mobile degradation (`YOUTUBE_ANALYTICS_SPEC.md` §3.4) |

Bubble/word-cloud of the talent's most-used title terms, sized by `count`, grouped/coloured
by `lang` script bucket. **The §3.4 contract is binding:** it must ship a **table fallback**,
respect **`prefers-reduced-motion`** (no animation when the user opts out), and **degrade on
mobile** (Persona A's device) — e.g. fall back to a ranked term list below a viewport
threshold. **Guardrails:** within one talent only — terms are not compared across talents.

### 3.3 Growth sparklines — Personas A & B

| Field | Value |
| --- | --- |
| **Serves** | Persona A (glanceable, on Talent Detail) · Persona B (detailed, see §3.6) |
| **Consumes** | `talent_growth` — one row per talent, which the nightly job builds from `video_stats_history` |
| **Derived** | **View Velocity** = `(view_count[t] − view_count[t−window]) / days(window)` (`YOUTUBE_ANALYTICS_SPEC.md` §3.2) |
| **Builder** | New pure `src/domain/talent/growth.ts` — `buildGrowthSeries(history, window)` (null-safe deltas, plateau-aware) |
| **Render** | Custom SVG sparkline (tiny, inline, no axes) for the glanceable A view |
| **Scope** | **Never read `video_stats_history` on render.** Since #190 the series is precomputed nightly into `talent_growth` (one row per talent); the page reads that row (`ARCHITECTURE.md` §4.5.1) |

A small inline trend line of a stream's (or talent's aggregate) view growth — the "is this
still climbing?" glance. **Critical constraint:** `video_stats_history` is the one
potentially large table, and scoping alone could not bound it (an `IN` list over a talent's
videos cannot yield `captured_at` order from the `(video_id, captured_at)` PK, so every matching
row is fetched and sorted). It is therefore **precomputed nightly** into `talent_growth` and
never read at request time at all — see `ARCHITECTURE.md` §4.5.1. **Null-safety:** gaps
(hidden counts) break the line rather than reading as 0. The richer multi-series desktop
version is §3.6.

### 3.4 Activity Heatmap — Persona B

| Field | Value |
| --- | --- |
| **Serves** | Persona B · activity view (`/[lang]/talents?view=activity`) |
| **Consumes** | `analytics_snapshots['activity_heatmap']` → `ActivityHeatmapPayload` (`_associations.ts`) |
| **Payload** | `{ metric: 'stream_activity_volume', timeZone, dayOfWeekConvention, total, byDayOfWeek[7], byHour[24], grid[7][24] }` |
| **Render** | Custom SVG 7×24 grid (an `ActivityHeatmap` component already exists — extend/point it at the snapshot) |
| **Truthful data** | Render the payload's `timeZone` (`Asia/Tokyo`) caveat visibly; surface `computedAt` |

A day-of-week × hour grid of stream-start volume. The payload is **read-whole** (one small
JSONB row) — no per-render derivation. **Truthful-data guardrail:** the heatmap is bucketed
in a single reference timezone (JST); the payload carries `timeZone` and `dayOfWeekConvention`
precisely so the UI can label it honestly ("activity by JST hour"), not imply per-branch local
time. **Drill-in:** a bucket can link to the streams in that slot (future enhancement; the
snapshot itself stores counts, not ids).

### 3.5 Engagement-by-tag chart — Persona B

| Field | Value |
| --- | --- |
| **Serves** | Persona B · tag overview (`/[lang]/tags`) |
| **Consumes** | `analytics_snapshots['tag_engagement']` → `TagEngagementPayload` (`_associations.ts`) |
| **Payload** | `{ metric: 'median_engagement_density', formula, minSampleSize, tags: [{ tag, medianDensity, sampleSize }] }` |
| **Render** | Custom SVG horizontal bars (per-tag **median density**), sorted by density |
| **Framing** | **Association, not ranking** — this ranks *tags/games*, never *talents* |

Which games/themes correlate with higher **median engagement density** across the roster.
**This is the most ranking-adjacent component, so the framing rules are strict:** it ranks
**tags**, never **talents**; it is labelled as an **association** ("games fans engage with
most"), never a leaderboard; each tag shows its `sampleSize` and the published
`minSampleSize` gate so a thinly-sampled tag is visibly caveated; and density is the
**normalized** `(likes+comments)/views`, never raw counts. **Drill-in** (a tag → the streams
/ talents carrying it) needs a **separate read** — the snapshot payload stores only the
aggregate (`{ tag, medianDensity, sampleSize }`), not ids, exactly like the heatmap (§3.4).
`/tags/{tag}` does this: it reads every stream (`getStreams()`) and picks out the tag in
memory. The chart doesn't link to it yet.

### 3.6 Growth & trend charts (rich) — Persona B

| Field | Value |
| --- | --- |
| **Serves** | Persona B · Talent Detail (1024px and wider) |
| **Consumes** | `talent_growth`, the same series as §3.3 |
| **Render** | **Recharts** (the one place a chart library earns its weight — multi-series lines, axes, tooltips, optional zoom/brush) |
| **Constraint** | Client-only, **`next/dynamic` import**, code-split per route — **must not** reach Persona A's mobile path |

The desktop counterpart to the §3.3 sparkline: full multi-series growth-over-time (views /
likes / comments) with axes, tooltips, and a date brush. This is the deliberate, **bounded**
use of Recharts (see §4): its JS is dynamically imported, and **only** at 1024px and wider,
so phones never load it. Drives "trending this
week / what changed".

### 3.7 Mapping summary

| Component | Persona | Surface | Table / payload | Render |
| --- | --- | --- | --- | --- |
| Trophy Case | A | Talent Detail | `talent_milestones` | Tailwind cards (+ framer-motion) |
| Word Cloud | A | Talent Detail | `talent_terms` | Custom SVG (+ table fallback) |
| Growth sparkline | A | Talent Detail | `talent_growth` | Custom SVG |
| Activity Heatmap | B | `/talents?view=activity` | `analytics_snapshots['activity_heatmap']` | Custom SVG 7×24 |
| Engagement-by-tag | B | `/tags` | `analytics_snapshots['tag_engagement']` | Custom SVG bars |
| Growth/trend (rich) | B | Talent Detail (1024px and wider) | `talent_growth` | **Recharts** (dynamic) |

---

## 4. Technical stack

| Layer | Choice | Notes |
| --- | --- | --- |
| **Framework** | **Next.js 16** App Router, **RSC-first**, Cache Components (`use cache`) | This is **not** the Next.js in your training data — read `node_modules/next/dist/docs/` before writing code (`AGENTS.md`). Pages are async Server Components that read the cache layer and pass serializable props. |
| **UI** | **React 19**, **TypeScript**, **Tailwind CSS v4** | No Tailwind config file; the design tokens are in `src/app/globals.css`. Components are thin; logic lives in `src/domain/`. |
| **Lint/format** | **Biome** (`npm run lint` = `biome check`) | CI gate. |
| **Charting** | **Hybrid** (see rationale below) | Custom SVG (default) **+** Recharts (bounded). |
| **Motion** | **framer-motion**, `prefers-reduced-motion`-aware | Micro-interactions only (entrance, hover); never required to convey data. |
| **Testing** | Vitest (unit/component) · Storybook 10 stories · Playwright e2e | All three are CI `verify` gates. Each new component ships a story + the relevant tests. |

### 4.1 Hybrid charting — rationale

The codebase has a **deliberate, documented** convention (`docs/visualizations.md`): charts
are hand-rolled SVG or HTML fed by **pure `src/domain/` builders**, with **no charting
library** except Recharts for the rich growth chart (the orbit graph and heatmap are SVG;
the stream timeline's bars are HTML). That convention exists to keep the math exhaustively unit-testable, keep components
thin, and keep client payloads/JS lean (the 26 MB → <1 MB lesson). We **keep it as the
default** and add a chart library **only where it genuinely earns its bundle weight:**

- **Custom SVG (default)** — sparklines (§3.3), the activity heatmap (§3.4), engagement bars
  (§3.5), the word cloud (§3.2). These are simple geometry, render server-side or as tiny
  client leaves, and stay consistent with the existing viz. **No new dependency.**
- **Recharts (bounded)** — **only** the rich multi-series growth/trend charts (§3.6) for
  the desktop Talent Detail page, where hand-rolling axes, tooltips, legends, and a date brush
  would be net-negative effort. It is **client-only**, imported via **`next/dynamic`** (no
  SSR), and only **at 1024px and wider**, so it never reaches Persona A's phone. If a lighter
  library (e.g. an SVG-primitive lib) covers the need, it may substitute
  — the requirement is "lightweight, dynamically imported, desktop-only", not Recharts
  specifically.
- **framer-motion** — micro-interactions, used only in the Trophy Case. Must honour
  `prefers-reduced-motion` and never be load-bearing for meaning or a11y.

> **Bundle guardrail (binding).** Recharts and framer-motion are client-side. They must be
> dynamically imported and code-split so a Persona A mobile request transfers neither unless
> the specific component that needs it is on that route. This is enforced per child issue and
> verified in review.

---

## 5. Read-layer plan

**No request-path fetching.** The pages use **cached, tagged read helpers** in
[`src/db/queries.ts`](../src/db/queries.ts), each a `use cache` entry (`cacheLife('hours')` +
`cacheTag`). Simplified signatures:

```ts
// per talent; all three also have talentTag(id)
getTalentMilestones(talentId): Promise<TalentMilestone[]>    // talent_milestones, TALENTS_TAG
getTalentTerms(talentId): Promise<TermFrequency[]>           // talent_terms (top ~50), TALENTS_TAG
getTalentGrowth(talentId): Promise<GrowthSeries>             // talent_growth, ANALYTICS_TAG + STREAMS_TAG
// shared by the activity view and /tags
getAnalyticsSnapshots(): Promise<{ tagEngagement, activityHeatmap, computedAt }>  // ANALYTICS_TAG
```

Constraints (all from `ARCHITECTURE.md` §3–4 and `YOUTUBE_ANALYTICS_SPEC.md`):

- **Never read `video_stats_history` on the request path.** The nightly job reads it and
  stores the results (§3.3).
- **`getAnalyticsSnapshots()` reads all of `analytics_snapshots`**, including the rows for
  other boards. Those boards use their own one-row reads.
- **Separate reads.** Milestones, terms and growth are separate reads, each streamed in its own
  `<Suspense>`, rather than part of `getTalentPageData`.
- **Cache refresh.** After the nightly job, `POST /api/revalidate-analytics` revalidates only
  `ANALYTICS_TAG`. Growth and the snapshots have that tag. Milestones and terms don't, and
  nothing revalidates `talentTag(id)`, so the job's new values for them appear on their
  normal `cacheLife('hours')` schedule (tags: [`src/db/tags.ts`](../src/db/tags.ts)).
- **Provenance through to the view.** Reads carry `fetched_at` / `computed_at` so every
  surface can render "data as of …".

---

## 6. Phasing & child issues

> **The original plan.** Its `/analytics` boards are now on `/talents?view=activity` and
> `/tags`, and growth data comes from `talent_growth`. The planned links from the heatmap
> and the engagement chart don't exist yet.

Each phase ships as its own granular branch/PR referencing `Part of #75` (per
`WORKFLOW_RULES.md` §1.3). Phases are ordered to deliver Persona A's high-frequency mobile
value first, then Persona B's macro dashboard, then richer trends, then polish.

| Phase | Child issue | Delivers | Consumes | Render |
| --- | --- | --- | --- | --- |
| **1** | Persona A Trophy Case | Trophy Case + Word Cloud + glanceable growth sparkline on Talent Detail; "data as of"; table fallback + reduced-motion; read helpers `getTalentMilestones` / `getTalentTerms` / `getTalentGrowth` | `talent_milestones`, `talent_terms`, `video_stats_history` (scoped) | Custom SVG / Tailwind |
| **2** | Persona B Macro Dashboard | Activity Heatmap + Engagement-by-tag chart on `/analytics`, each with drill-in to talents; read helper `getAnalyticsSnapshots` | `analytics_snapshots` (`activity_heatmap`, `tag_engagement`) | Custom SVG |
| **3** | Growth & trends (rich) | Multi-series growth/velocity charts (Recharts, dynamic, desktop-only) + "trending this week"; deep-linkable | `video_stats_history` (scoped) | Recharts |
| **4** | Polish & share | framer-motion micro-interactions across the above (reduced-motion-aware); shareable / OG-image milestone stat cards | — (composes prior phases) | framer-motion |

Each child issue:

- Names the **persona (A/B)**, the **journey stage**, and the **data dependency** (per
  `UX_STRATEGY.md` §5 guidance).
- Ships the pure builder + thin component + **Storybook story + Vitest + Playwright e2e**
  (the CI `verify` gates).
- Verifies the **bundle guardrail** (no chart-lib JS on Persona A's path).
- Passes its own **Strict Lead Engineer self-review** (`WORKFLOW_RULES.md` §2.3).

> Phases 1–2 are independent of 3–4 and can proceed in parallel once this spec merges.

---

## 7. Risks & open questions

| # | Risk / question | Disposition |
| --- | --- | --- |
| R1 | **Ranking-shaming via the engagement-by-tag chart** (§3.5) | Ranks **tags**, never talents; labelled an *association*; shows `sampleSize` + `minSampleSize`; normalized density only. No default cross-talent raw-count leaderboard anywhere. |
| R2 | **Recharts bundle reaching Persona A's mobile page** | `next/dynamic`, desktop-only routes, per-route code-split; verified in each child PR. A lighter lib may substitute. |
| R3 | **`video_stats_history` whole-table derivation on render** | Forbidden — pages read the nightly `talent_growth` table instead (`ARCHITECTURE.md` §4.5.1). |
| R4 | **Word-cloud a11y / mobile** | Binding §3.4 contract: table fallback, `prefers-reduced-motion`, mobile degradation. |
| R5 | **Heatmap timezone honesty** | Render the payload's `timeZone` (JST) caveat; do not imply per-branch local time. |
| R6 | **Null counts rendered as 0** | All formatters render null → "—"; sparklines break the line on gaps; never coerce to 0. |
| Q1 | Fold milestones/terms/growth into `getTalentPageData` vs separate reads? | Decide per Phase 1 child issue on payload-size grounds; default to folding if the page stays one lean entry. |
| Q2 | i18n of milestone `label` / terms (EN/JA) | Labels are generated by the job in canonical form; localization strategy (translate vs display-as-is) decided in the Phase 1 child issue. |
| Q3 | Compare-two-talents (`UX_STRATEGY.md` §5 P1) | Out of scope for this Epic's phases; spin off as a sibling Epic — comparison must stay association-framed, not a 1-v-1 "winner". |

---

## 8. Acceptance checklist

This is the original checklist for the **spec** Epic
([#75](https://github.com/shun2218-dev/holosphere/issues/75)). The Epic is closed and the boxes
were never ticked, so they don't show open work:

- [ ] `docs/UI_SPEC.md` merged into `develop` with target-audience recap, component→table
      mapping, the hybrid technical stack, and a granular phasing strategy.
- [ ] Every visualization maps to a **real** table / payload type in `src/db/schema.ts`
      (`talent_milestones`, `talent_terms`, `video_stats_history`, `analytics_snapshots`).
- [ ] The **no-shaming / no-ranking** rule (principle 1) is honoured by every component,
      especially the engagement-by-tag chart.
- [ ] Off-render / scoped-read constraints stated for `video_stats_history` (`ARCHITECTURE.md`
      §3).
- [ ] Phasing lets each phase ship as its own granular child issue (`Part of #75`).
- [ ] **No application code, components, or API routes introduced by this Epic.**

> **Guidance for the implementing child issues** (carried from `YOUTUBE_ANALYTICS_SPEC.md` §7
> and `UX_STRATEGY.md` §5): name the persona, the journey stage, and the data dependency;
> reuse the pure-builder + thin-component pattern; keep the request path read-only; and ship
> the story + tests that the CI `verify` gate requires.

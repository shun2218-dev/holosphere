# HoloSphere — UX Strategy: Personas & Journey Map

_Status: living document · Audience: product, design, engineering (human + AI agents) · Last updated: 2026-06-13_

This document defines **who** HoloSphere is for and **how** they move through it, so
that upcoming **Analytics Expansion** work is grounded in real user goals rather than
"data we happen to have." Use it to prioritize dashboard features, decide what to surface
by default, and write acceptance criteria that reference a concrete user need.

HoloSphere is a **VTuber fandom analytics site** built on the Hololive roster: it
visualizes the collaboration network (orbit graph), stream activity over time, and
per-talent analytics (content mix, top games, collaborators, airtime, celebrations).
See [`docs/visualizations.md`](./visualizations.md) and
[`docs/ARCHITECTURE.md`](./ARCHITECTURE.md).

Contents:

1. [Design principles](#1-design-principles)
2. [Persona A — "Oshi" Devotee](#2-persona-a--the-oshi-devotee)
3. [Persona B — Fandom Explorer / Clip Curator](#3-persona-b--the-fandom-explorer--clip-curator)
4. [Customer journey map](#4-customer-journey-map)
5. [Feature implications for the analytics dashboard](#5-feature-implications-for-the-analytics-dashboard)

---

## 1. Design principles

- **Respect the oshi.** Fans are emotionally invested in *specific* talents ("oshi" = the
  one you support). Stats must feel celebratory and fair, never reductive or ranking-shaming.
- **Glanceable first, deep on demand.** Lead with one clear insight; let curious users
  drill down. Most sessions are short and mobile.
- **Truthful data.** Metrics are only as fresh as the last ingestion/metrics sweep — never
  imply real-time precision we don't have (see the cron cadence in `ARCHITECTURE.md`).
- **Discovery through connection.** The collaboration network is the product's signature;
  every view should offer a path to "who else?" and "what next?".

---

## 2. Persona A — "The Oshi Devotee"

| Field | Detail |
| --- | --- |
| **Name / archetype** | Aoi, 24 — dedicated single-oshi fan |
| **Tech context** | Mobile-first (watches streams on the same phone), low patience for slow loads, often on the move |
| **Fandom depth** | Deep on **1–3 talents**, shallow on the rest of the roster |
| **Primary goal** | "Show me everything about *my* oshi — how much they stream, what they play, who they collab with, and when their next celebration is." |
| **Secondary goals** | Feel proud of their oshi's activity; not miss birthdays/anniversaries; find recent collab partners to watch next |
| **Key pages** | Talent Detail (`/[lang]/analytics/[talentId]`), Celebration calendar |
| **Emotional drivers** | Affection, pride, belonging, fear-of-missing-out |
| **Frustrations** | Slow talent pages (the exact prod issue in `ARCHITECTURE.md` §3); stats that feel cold or judgmental; stale/missing data; English-only when they read Japanese (note: i18n EN/JA exists) |
| **"Wow" moment** | Their oshi's content-mix bar + top games + collaborator list loads instantly and feels like a personalized trophy case |
| **Success metric** | Returns around each of their oshi's streams; reaches the talent page in ≤2 taps; revisits before celebrations |

**What this persona demands of the build:** the Talent Detail page must be **fast in
production** (the per-talent cache-scoping fix), **localized**, and **celebration-aware**.
This persona is the primary beneficiary of the §4 performance work.

---

## 3. Persona B — "The Fandom Explorer / Clip Curator"

| Field | Detail |
| --- | --- |
| **Name / archetype** | Sam, 31 — broad fan, sometimes makes clips/threads/wiki edits |
| **Tech context** | Desktop-first, multi-tab, comfortable with charts and filtering |
| **Fandom depth** | Broad across **generations/branches**; uses the network to *discover* talents |
| **Primary goal** | "Show me the shape of the whole fandom — who collaborates with whom, which games/trends are rising, and where the interesting connections are." |
| **Secondary goals** | Find a non-obvious stat worth sharing; spot collab clusters; compare generations/branches |
| **Key pages** | Home orbit graph, `/[lang]/analytics` dashboard, collaboration graph, category/game trends, then drill into Talent Detail |
| **Emotional drivers** | Curiosity, mastery, the thrill of discovery, social capital from sharing |
| **Frustrations** | Dead-ends (a chart with no "drill in"); no way to compare; data they can't trust or cite; nothing shareable |
| **"Wow" moment** | Notices a surprising collaboration cluster or a rising game trend, drills from the graph into a talent, and finds a stat worth posting |
| **Success metric** | Long, multi-page exploratory sessions; high graph→talent click-through; shares/links out |

**What this persona demands of the build:** rich **cross-talent comparisons**, **trend
over time** (the `video_stats` time-series extension in `ARCHITECTURE.md` §6.2), and
**deep-link / shareable** views. This persona is why the analytics dashboard should grow
beyond per-talent pages.

---

## 4. Customer journey map

The same five stages, read through both personas. "Opportunity" entries are the seeds for
the analytics roadmap (§5).

| Stage | Devotee (A) goal | Explorer (B) goal | Touchpoints | Emotion | Pain points today | Opportunity |
| --- | --- | --- | --- | --- | --- | --- |
| **1. Awareness** | Hears "there's a site with my oshi's stats" | Sees a shared chart/clip citing HoloSphere | External link, social share, search | Curiosity / skepticism | Shared views aren't deep-linkable or visually self-explanatory | Shareable, OG-image-rich deep links to talent & dashboard views |
| **2. First visit** | Find their oshi fast | Grasp the whole network at a glance | Home orbit, site nav, language | Hope / mild overwhelm | First load of a talent page is slow in prod; no fast search to a specific talent | Fast talent search/jump; performant Talent Detail (§ARCHITECTURE perf fix) |
| **3. Exploration** | Read oshi's content mix, top games, collaborators, airtime | Traverse collab graph; scan game/category trends across gens | Talent Detail, collab graph, trends, heatmap, leaderboard | Delight / focus | Charts under-explain; few drill-in paths; no comparison; data freshness unclear | "Compare two talents"; consistent drill-in from every chart; visible "data as of" timestamp |
| **4. Engagement / habit** | Return around streams & before celebrations | Return to catch new trends, build a clip series | Celebration calendar, trends, talent pages | Loyalty / satisfaction | No reason to return between events; no notion of "what changed since last visit" | "What's new / trending this week"; celebration reminders; growth (views/likes over time) via `video_stats` |
| **5. Advocacy / retention** | Share pride in their oshi's milestones | Publish a finding others cite | Share links, embeds, milestone callouts | Belonging / pride | Nothing packaged to share; milestones not highlighted | Auto-surfaced milestones ("100th Minecraft stream"); embeddable stat cards |

---

## 5. Feature implications for the analytics dashboard

Prioritized backlog seeds derived directly from §2–§4. Each is a candidate for its own
GitHub Issue (keep them granular, per `WORKFLOW_RULES.md`). Engagement/metric features
depend on the `video_stats` pipeline in [`ARCHITECTURE.md`](./ARCHITECTURE.md) §6.

| Priority | Feature | Serves | Depends on |
| --- | --- | --- | --- |
| **P0** | Fast, performant Talent Detail page | A (primary), B | `ARCHITECTURE.md` §4 (per-talent cache scoping) |
| **P0** | Talent quick-search / jump-to-oshi | A | — (client + existing roster) |
| **P1** | "Data as of \<timestamp\>" freshness indicator | A, B (trust) | metrics/ingestion `fetched_at` |
| **P1** | Compare two talents side-by-side | B | existing per-talent aggregates |
| **P1** | Drill-in from every chart (graph/trend → talent) | B | consistent linking |
| **P2** | Engagement metrics (views/likes/comments) on talent & stream | A, B | `video_stats` table (§6.2) |
| **P2** | Trend-over-time charts (growth) | B | `video_stats` **time-series** extension (§6.2) |
| **P2** | "Trending this week" / "what changed" feed | A, B (retention) | `video_stats` deltas |
| **P3** | Milestone detection + shareable stat cards / OG images | A, B (advocacy) | aggregates + metrics |
| **P3** | Celebration reminders (opt-in) | A | celebration calendar (exists) |

> **Guidance for agents.** When proposing a new dashboard feature, name the persona
> (A/B), the journey stage, and the data dependency it requires. If it needs YouTube
> metrics, it depends on the cron pipeline — read [`docs/YOUTUBE_API_RULES.md`](./YOUTUBE_API_RULES.md)
> first and never fetch on the request path.
</content>

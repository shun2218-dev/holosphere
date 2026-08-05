# HoloSphere — Object Model & View Matrix (OOUI)

_Status: normative · Audience: contributors (human + AI agents) · Last updated: 2026-08-04 · Tracks: [#241](https://github.com/shun2218-dev/holosphere/issues/241)_

This document is the **canon for HoloSphere's object-oriented UI (OOUI)**. It names the
objects the product is made of, fixes the views each object gets, and defines how a visitor
moves between them. Every Phase 1–4 child issue of [#241](https://github.com/shun2218-dev/holosphere/issues/241)
implements a slice of the target state described here.

> **Scope.** This is a *model*, not a visual design. It says what the objects are, what
> views they have, and what the URLs are. It does not specify layout, color, or copy —
> those stay in [`docs/UI_SPEC.md`](./UI_SPEC.md) and [`docs/UX_STRATEGY.md`](./UX_STRATEGY.md).

It is governed by — and must not contradict — these normative documents:

- [`docs/UX_STRATEGY.md`](./UX_STRATEGY.md) — the two personas and the "respect the oshi" principles.
- [`docs/YOUTUBE_ANALYTICS_SPEC.md`](./YOUTUBE_ANALYTICS_SPEC.md) — the **no-shaming / no-ranking** guardrail.
- [`docs/YOUTUBE_API_RULES.md`](./YOUTUBE_API_RULES.md) — no external fetching on the request path, ever.
- [`docs/ARCHITECTURE.md`](./ARCHITECTURE.md) §3–4 — never derive over the whole dataset on render.
- [`docs/visualizations.md`](./visualizations.md) — the pure `src/domain/` builder + thin component pattern.

Contents:

1. [Why OOUI](#1-why-ooui)
2. [The objects](#2-the-objects)
3. [View matrix](#3-view-matrix)
4. [Navigation graph](#4-navigation-graph)
5. [Vocabulary](#5-vocabulary)
6. [Hard guards](#6-hard-guards)
7. [Layering rules](#7-layering-rules)

---

## 1. Why OOUI

OOUI means the UI is organized **noun first, verb second**: a visitor picks an object, then
acts on it. The opposite — a screen per task or per visualization — makes the same object
appear in many bespoke shapes and leaves it unreachable from most of them.

HoloSphere drifted into the second shape as boards accumulated. Symptoms, all verifiable in
the tree before Phase 1:

- The same talent is represented by three near-identical row types
  (`NowRisingRow`, `ComebackRow`, `CrystalBallRow`), each re-declaring
  `talentId` / `talentName` / `talentColor`.
- Eight board components render a talent's identity (id + name + brand color) and offer **no
  way to open that talent** — `NowRising`, `Comeback`, `CrystalBall`, `OshiSongTop`,
  `SongHistoryTimeline`, `TrophyCase`, `CollaborationGraph`, `CrossBranchCovers`. Several of
  them do link the *video* out to YouTube, so the only navigation offered by a page full of
  talents is off-site.
- Four more (`BranchMatrix`, `EngagementByTag`, `WordCloud`, `GameCategoryTrends`) are built
  entirely on axes — branches, tags, categories — that have no view to navigate to at all.
- Two routes render the same object's single view (`/talents/[id]` and `/music/talents/[id]`).
- Two routes (`/analytics`, `/orbit`) are named after a purpose or a visualization rather
  than an object.

The model below is what those symptoms are measured against.

---

## 2. The objects

### 2.1 First-class objects

An object is first-class when a visitor can meaningfully **name it, list it, and open it**.

| Object | Identity | What it is |
| --- | --- | --- |
| **Talent** | `talents.id` (roster slug, e.g. `pekora`) | A hololive talent. The most common reason to visit. |
| **Song** | `songKey` (canonical, alias-folded) | A musical work, independent of who sang it. Its members are Videos. |
| **Video** | YouTube video id | One upload — a cover, an original song, or an archived stream. |
| **Branch** | `BranchId` (`JP` / `DEV_IS` / `EN` / `ID`) | A hololive branch. Has members and a collective history. |
| **Tag** | tag string (game, category, or theme) | What a Video is about. Already the axis of three boards. |

**Stream vs Video.** The DB has one table (`streams`) covering both archived live streams and
uploads. They are the **same object** at the UI level: one YouTube video id, one page. The UI
says *Video*; `Stream` survives only as the DB/ingestion name. See §5.

### 2.2 Dependent objects

These are always shown **in the context of an owner** and never get their own URL.

| Object | Owner | Notes |
| --- | --- | --- |
| **Generation / unit** | Branch | A sub-grouping used for ordering and labels, not a destination. |
| **Milestone** | Talent | The Trophy Case entries; shareable via OG image, not via a page. |
| **Anniversary** | Song, Talent | A computed badge on an existing view. |
| **Collaboration** | Talent × Talent | A *relationship*, not a thing. It is rendered as an edge on a Talent-collection view (the orbit) and as a list on a Talent's single view. It never gets its own URL. |

> **Why Collaboration is not first-class.** It has no stable identity a visitor would name
> or bookmark ("Pekora × Marine" is a pair, not an entity with a history page). Modelling it
> as a first-class object would create an unbounded URL space (n² pairs) for content that is
> already fully expressed on both participants' pages.

---

## 3. View matrix

Every first-class object gets a **collection view** and a **single view**. A collection view
may have several *presentations* (grid, map, chart) selected by a URL parameter — a
presentation is never its own route.

Legend: ✅ exists · 🔁 exists but must move · ➕ to be added · — not applicable.

### 3.1 Talent

| View | Current URL | Target URL | Status |
| --- | --- | --- | --- |
| Collection | `/{lang}/talents` | `/{lang}/talents` | ✅ |
| Collection — collaboration map | `/{lang}/orbit` | `/{lang}/talents?view=collab` | 🔁 (Phase 4) |
| Collection — activity & metrics | `/{lang}/analytics` | `/{lang}/talents?view=activity` | 🔁 (Phase 4) |
| Single | `/{lang}/talents/{id}` | `/{lang}/talents/{id}` | ✅ |
| Single — music sub-view | `/{lang}/music/talents/{id}` | `/{lang}/talents/{id}/music` | 🔁 (Phase 4) |

The default ordering of the Talent collection is **branch → generation → debut date**, never a
metric (§6).

**Metadata under `?view=`.** `/orbit` and `/analytics` each own a `generateMetadata`, a
`localeAlternates` entry, and a sitemap row today. Folding them into presentations of one
route collapses that, so Phase 4 must: (a) keep the old paths serving a **308** to the new
URL, so shared links and search results survive; (b) branch `generateMetadata` on the
`?view=` value, so each presentation keeps its own title/description rather than inheriting
the collection's; and (c) list **only the default presentation** in `sitemap.ts` — the
alternates of a presentation point at the same canonical collection URL.

### 3.2 Song

| View | Current URL | Target URL | Status |
| --- | --- | --- | --- |
| Collection | — | `/{lang}/music/songs` | ➕ (Phase 4) |
| Single (cover lineage) | `/{lang}/music/songs/{songKey}` | unchanged | ✅ |

### 3.3 Video

| View | Current URL | Target URL | Status |
| --- | --- | --- | --- |
| Collection (music only) | `/{lang}/music` | `/{lang}/music` | ✅ (`SongCard` → `VideoCard`) |
| Single | — | **none — links out to YouTube** | decided, see below |

**Decision: Video has no single view.** The product owns metadata and derived metrics, not the
content; the visitor's intent on selecting a video is to *watch it*, and every path to it
already ends at `youtube.com/watch`. A local Video page would be a thin wrapper that competes
with the real destination. Everything HoloSphere knows about a video is therefore surfaced on
the collections and on its owners' single views (Talent, Song).

This is the one deliberate exception to "every first-class object gets a single view", and it
is why `VideoRef` (Phase 1) carries an external `watchUrl` rather than an internal `href`.

**Known gap: there is no general Video collection.** `/music` lists only music videos; the
~83k archived streams are reachable only as aggregates (the activity timeline, a talent's
Recent Videos strip) and never as a browsable, filterable list. That is a real hole in this
model, and it is **out of scope for [#241](https://github.com/shun2218-dev/holosphere/issues/241)**:
a collection over the full `streams` slice needs a paging/read strategy of its own (the
whole-slice read is what the cached aggregates exist to avoid), which is a data-layer design
task, not an IA one. Recorded here so it is not mistaken for solved.

### 3.4 Branch

| View | Current URL | Target URL | Status |
| --- | --- | --- | --- |
| Collection | — | **none — the four singles are linked directly** | decided, see below |
| Single | — | `/{lang}/branches/{branch}` | ➕ (Phase 4) |
| As a filter value | `?branch=` on Talent/Video collections | unchanged | ✅ |

**Decision: Branch has no collection view.** There are exactly four branches and the set is
effectively fixed, so a collection view would be a page containing four links — navigation
furniture, not a view of data. The four singles are reached from the branch chips that
already exist on the Talent collection and from a Talent's own header.

A Branch single view is a *scoped composition*: its members (Talent collection scoped to the
branch), its history (Stream activity scoped to the branch), and its cross-branch covers.

### 3.5 Tag

| View | Current URL | Target URL | Status |
| --- | --- | --- | --- |
| Collection | — | `/{lang}/tags` | ➕ (Phase 4) |
| Single | — | `/{lang}/tags/{tag}` | ➕ (Phase 4) |

A Tag single view lists the Videos carrying it and the Talents who stream it. It is what
`topGames` and `EngagementByTag` link into (A-6). **Not** `WordCloud`: those are terms
extracted from stream titles, not tags, so most of them have no tag view to reach.

**Revised in Phase 4: Tag does get a collection view.** The original decision here was that
tags would only ever surface inside other views. Retiring `/analytics` forced the question,
because two of its boards — engagement by tag and category trends — have the *tag* as their
axis, not the talent. They are not views of the roster and could not move to
`/talents?view=…` without recreating the same category error one level down. `/tags` is
where they belong: the collection view of the object they are actually about.

---

## 4. Navigation graph

Every arrow below must be traversable in the shipped UI. An object rendered without its
outgoing arrow is the defect class Phase 2 exists to fix.

```
                        ┌──────────────────────┐
                        │  Home hub  /{lang}   │
                        └──────────┬───────────┘
             ┌─────────────────────┼─────────────────────┐
             ▼                     ▼                     ▼
     ┌───────────────┐     ┌───────────────┐     ┌───────────────┐
     │ Talents       │     │ Videos        │     │ Songs         │
     │ /talents      │◄───►│ /music        │◄───►│ /music/songs  │
     │ (+?view=…)    │     │               │     │               │
     └───────┬───────┘     └───────┬───────┘     └───────┬───────┘
             ▼                     ▼                     ▼
     ┌───────────────┐      (YouTube, external)   ┌───────────────┐
     │ Talent        │                            │ Song          │
     │ /talents/{id} │───────────────────────────►│ /music/songs/ │
     │  └ /music     │◄───────────────────────────│      {songKey}│
     └───┬───────┬───┘                            └───────────────┘
         │       │
         ▼       ▼
  ┌──────────┐ ┌──────────────┐
  │ Branch   │ │ Tag          │
  │ /branches│ │ /tags/{tag}  │
  │   /{id}  │ │              │
  └────┬─────┘ └──────┬───────┘
       │              │
       └──────────────┴────────► back into Talents / Videos (scoped)
```

Rules the graph implies:

1. **Every object representation is a link to that object's view.** A talent dot with a name,
   anywhere on the site, navigates to that talent. A song title navigates to its hub. A video
   title opens the video on YouTube.
2. **Selection is not navigation.** Where selection means "scope this view" (the orbit's node
   toggle, a facet chip), it keeps that meaning — and a separate, explicit affordance
   navigates to the object.
3. **Every single view names its parent collection** through a shared `Breadcrumb`, so "back"
   returns to the list the visitor came from.
4. **Cross-object arrows are symmetric.** If a Talent links to its Songs, the Song hub links
   back to its singers.

---

## 5. Vocabulary

The object names in §2 are the product's vocabulary. Code, dictionary keys, test ids, and
user-facing copy use them and nothing else.

| Use | Do not use | Notes |
| --- | --- | --- |
| **Talent** | oshi, singer, host, member | `oshi` may appear in *copy* addressed to the fan ("your oshi"), never as an identifier. `hostId` stays in the DB/ingestion layer. |
| **Video** | stream, upload, clip | `Stream` remains the DB table and ingestion type name only. A UI symbol named `Stream*` is a bug after Phase 3. |
| **Song** | track, music, cover | A *cover* is a Video that belongs to a Song, not a separate object. `music` survives only as the URL segment and section name. A **dance cover** (踊ってみた) belongs to the Song too — it is a performance *of* it — so it appears in the Song's lineage with its own badge, while `/music`'s catalog list (songs *as sung*) leaves it out (#189). |
| **Branch** | region, group | `Generation` is the sub-unit and is a label, not an object. |
| **Tag** | game, category, theme | Tags have kinds (game / category / theme); the object is `Tag`. |

Dictionary namespaces follow the objects: `talent` (single), `talents` (collection), `song`,
`songs`, `video`, `videos`, `branch`, `tag`. Re-namespacing the dictionary is **out of scope
for #241** (tracked as Phase 5) — new keys added by Phases 1–4 must already follow this shape.

---

## 6. Hard guards

OOUI does not relax any existing product rule. Two in particular constrain this refactor.

### 6.1 No shaming, no ranking (from `docs/YOUTUBE_ANALYTICS_SPEC.md`)

Making objects listable and sortable must not turn the roster into a scoreboard.

- The **default** order of the Talent collection is branch → generation → debut. Never a metric.
- Metric-ordered presentations (airtime, rising, devotion) live behind an **explicit** view
  switch and keep their existing framing and caveats.
- A Branch or Tag single view may not rank the talents inside it.
- Ranking Songs by how widely they are covered stays permitted — it ranks the *work*, not a person.

### 6.2 No fetching on the request path (from `docs/YOUTUBE_API_RULES.md`)

Every view in §3 reads the database through the `use cache` layer in `src/db/queries.ts`.
New views are compositions of existing cached reads plus pure `src/domain` derivation. No
phase of #241 adds a YouTube API call, and none adds a DB migration.

---

## 7. Layering rules

The OOUI layering, outermost to innermost. Each layer may import only from the layers below it.

```
route          src/app/[lang]/…            composition + URL state; no derivation logic
  └─ object views  src/components/…        components named after objects (TalentCard, VideoCard, TalentChip)
       └─ view models  src/domain/view/…   TalentRef / VideoRef — the serializable
            │                              shape of an object on screen
            └─ domain   src/domain/{talent,song,video,branch,tag}/
                 │                         pure derivation, organized per object
                 └─ db   src/db/queries.ts cached reads
```

Song has no ref yet: its first real caller is the Song collection view (§3.2,
Phase 4), and a view model with no user only turns out to be the wrong shape
when one finally arrives.

The view models live at **`src/domain/view/`**, not a sibling `src/view/`: they are pure,
framework-free, and serializable exactly like the rest of `src/domain`, and keeping them
inside it means the Phase 3 reorganization moves one tree rather than reconciling two.

- **A component is named after the object it presents**, not the board it appears on. Boards
  are compositions: `RankingBoard` + `TalentRef[]` rather than a bespoke `NowRising`.
- **A view model is the only shape that crosses into a client component.** Raw stream rows
  never do (see `ARCHITECTURE.md` §4 — they once bloated a prerender to ~26MB).
- **A component never imports `src/ingestion`.** (Existing rule from #154; unchanged.)
- **URL state is the only view state** for collections: filters, sort, and paging live in the
  query string via the per-object URL codecs, so every view is shareable and back-button-correct.

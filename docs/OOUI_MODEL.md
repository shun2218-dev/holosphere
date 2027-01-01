# HoloSphere — Object Model & View Matrix (OOUI)

_Status: normative · Audience: contributors (human + AI agents) · Last updated: 2026-12-27 · Tracks: [#241](https://github.com/shun2218-dev/holosphere/issues/241)_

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
the tree before Phase 1 (several of these components have since been replaced; #419
removed `NowRising`, `Comeback` and the cross-branch matrix from the activity view, and
#428 removed `OshiSongTop` and `SongHistoryTimeline`):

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
| **Branch** | `BranchId` (`JP` / `EN` / `ID`) | A hololive branch. Has members and a collective history. |
| **Tag** | tag string (game, category, or theme) | What a Video is about. Already the axis of three boards. |
| **Live** | `slug` in `src/data/lives.ts` | A solo live, group live, fes. or tour, past (#501) or announced (#511). Kept by hand with its sources, not in the database. |

**Stream vs Video.** The DB has one table (`streams`) covering both archived live streams and
uploads. They are the **same object** at the UI level: one YouTube video id, one page. The UI
says *Video*; `Stream` survives only as the DB/ingestion name. See §5.

### 2.2 Dependent objects

These are always shown **in the context of an owner** and never get their own URL.

| Object | Owner | Notes |
| --- | --- | --- |
| **Generation / unit** | Branch | A sub-grouping used for ordering and labels, not a destination. |
| **Milestone** | Talent | Shown in 盛り上がった動画 (`TalentMoments`). Sharing one links to that place on the talent's page, with a preview picture of its own; it has no page. |
| **Anniversary** | Song, Talent | A computed badge on an existing view. |
| **Collaboration** | Talent × Talent | A *relationship*, not a thing. It is rendered as an edge on a Talent-collection view (the orbit) and as a list on a Talent's single view. Since v1.24.0 (#400, owner decision 2026-12-03) a pair also has one subordinate view, `/talents/[a]/with/[b]`: the list of streams both were in. It is reached from the talent page's collaborators section and, since #430, from the collab view: each count on the map and in its list links to the pair (HPL-pc, HPL-sp). It is a filtered list of Streams under a Talent, not a Collaboration object: no ranking of pairs, no pair index, and only pairs that share streams are linked. Its count, like every collab count, is sessions: one event streamed from several channels is one, and Shorts are counted apart (#426, `UI_SPEC.md` §3.8). |

> The pair page (#400, #430) doesn't change this: it is a view of Streams filtered by
> two Talents, linked from a Talent's page and from the collab view's counts, with a
> canonical URL per pair.
>
> **Why Collaboration is not first-class.** It has no stable identity a visitor would name
> or bookmark ("Pekora × Marine" is a pair, not an entity with a history page). Modelling it
> as a first-class object would create an unbounded URL space (n² pairs) for content that is
> already fully expressed on both participants' pages.

---

## 3. View matrix

Every first-class object gets a **collection view** and a **single view**. A collection view
may have several *presentations* (grid, map, chart) selected by a URL parameter — a
presentation is never its own route.

Legend: ✅ live at the target URL · — not applicable. Phase 4 shipped in v1.18.0. "Old URL"
is the address before it.

### 3.1 Talent

| View | Old URL | Target URL | Status |
| --- | --- | --- | --- |
| Collection | `/{lang}/talents` | `/{lang}/talents` | ✅ |
| Collection — collaboration map | `/{lang}/orbit` | `/{lang}/talents?view=collab` | ✅ (old URL redirects) |
| Collection — activity & metrics | `/{lang}/analytics` | `/{lang}/talents?view=activity` | ✅ (old URL redirects) |
| Single | `/{lang}/talents/{id}` | `/{lang}/talents/{id}` | ✅ |
| Single — music sub-view | `/{lang}/music/talents/{id}` | `/{lang}/talents/{id}/music` | ✅ (old URL redirects) |
| Single, by full name | `/{lang}/talents/usada-pekora` (and its sub-views) | `/{lang}/talents/pekora` | ✅ (308 from a hand-checked map, `src/data/talent-slug-aliases.ts`, #425) |

The default Talent collection has one section per branch, then one last section for people who
graduated or ended their activities. Inside each section, the order is **branch → generation →
debut date**, never a metric (§6).

**Metadata under `?view=`.** `/orbit` and `/analytics` used to have their own metadata and
sitemap rows. Now: (a) the old paths **308** to the new URLs, so shared links and search
results survive; (b) `generateMetadata` depends on `?view=`, so each presentation keeps its
own title and description; and (c) the sitemap (`src/seo/sitemap-urls.ts`) lists **only the
default presentation** — every presentation's alternates point at the collection URL.

### 3.2 Song

| View | Old URL | Target URL | Status |
| --- | --- | --- | --- |
| Collection | — | `/{lang}/music/songs` | ✅ |
| Single (every video of the song) | `/{lang}/music/songs/{songKey}` | unchanged | ✅ |

### 3.3 Video

| View | Old URL | Target URL | Status |
| --- | --- | --- | --- |
| Collection (music only) | `/{lang}/music` | `/{lang}/music` | ✅ (`VideoCard`) |
| Single | — | **none — links out to YouTube** | decided, see below |

**Decision: Video has no single view.** The product owns metadata and derived metrics, not the
content; the visitor's intent on selecting a video is to *watch it*, and every path to it
already ends at `youtube.com/watch`. A local Video page would be a thin wrapper that competes
with the real destination. Everything HoloSphere knows about a video is therefore surfaced on
the collections and on its owners' single views (Talent, Song).

This is the one deliberate exception to "every first-class object gets a single view", and it
is why `VideoRef` (Phase 1) carries an external `watchUrl` rather than an internal `href`.

**Known gap: there is no general Video collection.** `/music` lists only music videos; the
archived streams appear only in aggregates (such as the activity timeline), boards and short
lists (such as a talent's Recent Videos or the recent videos on `/tags/{tag}`), never as a
browsable, filterable list. That is a real hole in this model, and it is **out of scope for [#241](https://github.com/shun2218-dev/holosphere/issues/241)**:
a collection over the full `streams` slice needs a paging/read strategy of its own (the
whole-slice read is what the cached aggregates exist to avoid), which is a data-layer design
task, not an IA one. Recorded here so it is not mistaken for solved.

### 3.4 Branch

| View | Old URL | Target URL | Status |
| --- | --- | --- | --- |
| Collection | — | **none — the three singles are linked directly** | decided, see below |
| Single | — | `/{lang}/branches/{branch}` | ✅ |
| As a filter value | `?branch=` on Talent/Video collections | unchanged | ✅ |

**Decision: Branch has no collection view.** There are exactly three branches and the set is
effectively fixed, so a collection view would be a page containing three links — navigation
furniture, not a view of data. The links to the three singles are in the header's menu, on every
page (#636), in talents' own headers, and in each branch's title row (JP / EN / ID, #651). On the
Talent collection, a branch's heading links to it, while the tabs filter the collection.

A Branch single view is a *scoped composition* (#651): its groups with their active members in
roster order, the next lives, the newest songs, the birthdays and anniversaries to come, the
people who graduated, and the branch's total streams and airtime.

### 3.5 Tag

| View | Old URL | Target URL | Status |
| --- | --- | --- | --- |
| Collection | — | `/{lang}/tags` | ✅ |
| Single | — | `/{lang}/tags/{tag}` | ✅ |

A Tag single view lists recent Videos carrying it and the Talents who stream it. A talent's
most played games (`TalentGames`) and the tags on `/tags` (`EngagementByTag`) link to it.
**Not** `WordCloud`: those are terms extracted from stream titles, not tags, so most of them have no tag view to reach.

**Revised in Phase 4: Tag does get a collection view.** The original decision here was that
tags would only ever surface inside other views. Retiring `/analytics` forced the question,
because two of its boards — engagement by tag and category trends — have the *tag* as their
axis, not the talent. They are not views of the roster and could not move to
`/talents?view=…` without recreating the same category error one level down. `/tags` is
where they belong: the collection view of the object they are actually about.

### 3.6 Live

| View | Old URL | Target URL | Status |
| --- | --- | --- | --- |
| Collection | — | `/{lang}/lives` (`?kind=`, `?talent=`; `?view=calendar`, `?year=`) | ✅ (#503, #512) |
| Single | — | `/{lang}/lives/{slug}` (`?talent=`, `?show=`) | ✅ (#504) |

The ones still to come are first, soonest first (#511). The past ones follow, newest first, under
each year; there is no other order. `?view=calendar` shows one year as twelve months (#512): the
next live's year, unless `?year=` asks for another. `?show=` names a show by its `key`, which never changes; the
numbers in links from v1.33.0 and before still open the same show (#596). A tour's own page has a row for each city (#510). A live is past the day after its last day, in Japan. What isn't confirmed is said to be
unconfirmed: a live whose performers' names aren't known shows how many there were.
A past live without a setlist says it hasn't been confirmed yet, however long ago it was. It says it
couldn't be confirmed only when `live-setlists.ts` has a `none` record: the day someone looked and
the pages they looked at (#533).
On the single view, choosing a performer narrows the setlist (selection, §4 rule 2); the
sentence that names them links to their page. A song links to its page when it has one.
A Talent page lists their lives, and a Song page the lives it was sung at (#505). Neither has a
section when there are none.

---

## 4. Navigation graph

Every arrow below can be followed in the shipped UI. The header and its menu also link
every page to Home, `/music`, `/music/songs`, `/talents` and its two other views, `/lives` and its
calendar, `/tags` and the three branches (#636). The footer has the four sections. An object shown without a link to its own view
is a defect. Known gaps are listed after the rules.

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
  │ /{branch}│ │              │
  └────┬─────┘ └──────┬───────┘
       │              │
       └──────────────┴────────► one Talent. A Branch also goes back to
                                 Talents (a Tag's videos open on YouTube)

  Home ──► Tags (/tags) ◄──► Tag (/tags/{tag})
```

Rules the graph implies:

1. **Every object representation is a link to that object's view.** A talent dot with a name,
   anywhere on the site, navigates to that talent. A song title navigates to its hub. A video
   title opens the video on YouTube.
2. **Selection is not navigation.** Where selection means "scope this view" (the orbit's node
   toggle, a facet chip), it keeps that meaning — and a separate, explicit affordance
   navigates to the object.
3. **Every single view names its parent collection** through a shared `Breadcrumb`: the steps
   from home down to the page, a link for each one above it (#701). `pageTrail` makes one list for it and for
   the `BreadcrumbList` that search engines read. Views of one collection, such as `/music` and
   `/music/songs`, are joined by `ViewSwitch` instead (#641).
4. **Cross-object arrows are symmetric.** If a Talent links to its Songs, the Song hub links
   back to its singers.

Gaps found while preparing v1.20.0 (there may be others):

- **Rule 1:** the branches in `BranchMatrix`, in the headings on `/talents` and in a song
  page's "By branch" section aren't links.
  A video title on a talent's page opens YouTube, but only their music page links to songs.

---

## 5. Vocabulary

The object names in §2 are the product's vocabulary. Code, dictionary keys, test ids, and
user-facing copy use them and nothing else.

| Use | Do not use | Notes |
| --- | --- | --- |
| **Talent** | oshi, singer, host, member | `oshi` may appear in *copy* addressed to the fan ("your oshi"), never as an identifier. `hostId` stays in the DB/ingestion layer. |
| **Video** | stream, upload, clip | `Stream` remains the DB table and ingestion type name only. A UI symbol named `Stream*` is a bug after Phase 3. |
| **Song** | track, music, cover | A *cover* is a Video that belongs to a Song, not a separate object. `music` survives only as the URL segment and section name. A **dance cover** (踊ってみた) belongs to the Song too — it is a performance *of* it — so it appears in the Song's video list with its own label, while `/music`'s catalog list (songs *as sung*) leaves it out (#189). |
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

- In the **default** Talent collection, people who graduated or ended their activities are in
  one last section. Inside each section, the order is branch → generation → debut → roster
  file. Never a metric.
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
       └─ view models  src/domain/view/…   TalentRef / VideoRef / SongRef / LivePerson —
            │                              the serializable shape of an object on screen
            └─ domain   src/domain/{talent,song,video,branch,tag}/
                 │                         pure derivation, organized per object
                 └─ db   src/db/queries.ts cached reads
```

**Names of components (#669).** Name a component after the object it shows and how those
were chosen or arranged (`NearMilestoneVideos`, `RisingVideos`), never after a metaphor or a
look. A component used on one page may have a specific name. Move it to `ui/` under a general
name when a second place needs the same look and behaviour and it holds no domain rule. If a
redesign changes what it shows, rename it in the same PR: folder, story title, test ids and
docs. The names of stored data stay.

**Groups in Storybook (#669).** The part of a story's title before the `/` is the page the component
is on: `Home`, `Music`, `Talents` (the list), `Activity`, `Collab`, `Talent` (one talent's pages),
`Branches`, `Lives`, `Tags`. `Site` is the frame of every page (header, footer, moving between
pages, errors), `Shared` is what pages of several groups show, and `UI` is `src/components/ui/`.
The order of the groups is in `.storybook/preview.tsx`: add a new group there too.

`SongRef` was added with its first caller, the Song collection (§3.2).

The view models live at **`src/domain/view/`**, not a sibling `src/view/`: they are pure,
framework-free, and serializable exactly like the rest of `src/domain`, and keeping them
inside it means the Phase 3 reorganization moves one tree rather than reconciling two.

- **A component is named after the object it presents**, not the board it appears on. Boards
  are compositions of refs: `RisingVideos` and `NearMilestoneVideos` take rows of `VideoRef` +
  `TalentRef` rather than re-declaring a talent's fields (since #419 they replace
  `NowRising`, `Comeback` and the old ranked `RankingBoard`, which are gone).
- **A view model is the only shape that crosses into a client component.** Raw stream rows
  never do (see `ARCHITECTURE.md` §4 — they once bloated a prerender to ~26MB).
- **A component never imports `src/ingestion`.** (Existing rule from #154; unchanged.)
- **URL state is the only view state** for collections: filters, sort, and paging live in the
  query string via the per-object URL codecs, so every view is shareable and back-button-correct.

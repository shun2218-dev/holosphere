# Visualizations — developer spec

This document explains the collab view's visualizations (the **Collaboration
Orbit** graph and the **map around one talent**), the domain model they read
from, and how data flows from Postgres to the screen.

The guiding principle: **all aggregation and geometry lives in pure,
framework-free functions** under `src/domain/`. Components only render the output
of those functions. This keeps the math exhaustively unit-testable and the
components thin.

```
Postgres ──(Drizzle)──▶ src/db/mappers ──▶ domain models ──▶ src/domain (pure) ──▶ components (RSC/CSR)
            queries.ts        toTalent/toStream      Talent/Stream     graph/layout/timeline      SVG/DOM
```

---

## Domain model

Defined in [`src/domain/types.ts`](../src/domain/types.ts):

- **`Talent`** — `{ id, name, generation, debutDate, color }`. `generation` is one
  of the canonical `GENERATIONS` (`gen0`…`id_gen3`); `color` is
  a hex colour ([source](../src/data/hololive.ts)).
- **`Stream`** — `{ id, title, hostId, startedAt, durationMin, kind, participantIds, tags }`.
  `kind` is `'solo' | 'collab'`. `participantIds` includes the host; for a solo
  stream it is exactly `[hostId]`.
- **`FandomDataset`** — `{ talents, streams }`.

These are the contract. The DB layer ([`src/db/`](../src/db/)) maps rows into
exactly these shapes (`toTalent` / `toStream`), so nothing downstream knows or
cares that the data now comes from Postgres rather than a fixture.

---

## Collaboration Orbit

An orbital map of who collaborates with whom. Component:
[`CollaborationGraph.tsx`](../src/components/CollaborationGraph/CollaborationGraph.tsx).

### 1. Building the graph — `buildCollaborationGraph(talents, streams)`

[`src/domain/graph.ts`](../src/domain/graph.ts) folds streams into an undirected,
weighted graph:

- **Only `collab` streams contribute edges**; `solo` streams are ignored.
- Within a stream, participant ids are **de-duplicated**, and ids that don't
  resolve to a known talent are **skipped** (defensive against dirty data — one
  bad row can't blank the UI). A stream with `< 2` known participants is dropped.
- For every unordered pair of co-participants, an **edge** is recorded. Its
  **`weight`** = the number of distinct streams the two shared.
- Per node: **`degree`** = count of distinct collaborators; **`streamCount`** =
  number of collab streams the talent appeared in.
- Output is deterministic: nodes follow `talents` order; edges are sorted by
  `(source, target)` with `source < target` normalized.

`neighborsOf(graph, id)` returns the set of a talent's direct collaborators (used
for hover highlighting).

### 2. Positioning — `computeOrbitalLayout(graph, options?)`

[`src/domain/layout.ts`](../src/domain/layout.ts) turns the graph into SVG
coordinates. **Pure, no randomness, no time** — same input ⇒ same picture:

- Talents are grouped onto **concentric rings by debut generation** (inner ring =
  earliest generation). Only generations that actually appear get a ring.
- Within a ring, nodes are spaced evenly by angle, ordered by id; alternate rings
  get an angular offset so neighbours don't align radially (purely visual).
- **Node marker radius scales with `streamCount`** (between `minNodeRadius` and
  `maxNodeRadius`).
- Each edge becomes a **quadratic-bézier arc** bowed toward the center.

### 3. Rendering & interaction

`CollaborationGraph` is a Client Component (it owns hover/selection state). It:

- Renders orbit guide rings, edges, and talent nodes as SVG.
- Tracks `hoveredId ?? selectedId` as the **active** talent. While active, the
  talent and its neighbours stay lit; everyone else dims to `opacity: 0.25`.
- Clicking a node toggles selection and calls `onSelect?.(id | null)`.
- Has no filter of its own (#418): an optional `branch` prop shows only that
  branch. In the collab view, the picker's branch tabs set it through
  `CollabBranchProvider` (`src/components/CollabBranch/`). Lines are faint
  (`strokeOpacity` 0.12), and one sentence under the graph says what the rings,
  dots and lines mean.
- Shows an **explainer / details card** (`data-testid="graph-info-card"`):
  - **No active talent** → a "what is this" blurb + legend (ring = generation,
    dot size = collab streams, line thickness = shared streams).
  - **Active talent** → that talent's name, generation, collaborator count, and
    collab-stream count.

  The card is `aria-hidden` (the same data is already in each node's
  `aria-label`) and `pointer-events-none` so it never intercepts node clicks.

**Accessibility:** the `<svg>` is `role="group"` (not `img`, which would prune
the interactive children) with an accessible name; each node is a
`role="button"` with an `aria-label` like
`"Usada Pekora — 4 collaborators across 4 streams"`, focusable and operable by
keyboard (Enter/Space toggles selection).

---

## The map around one talent (#418)

`/talents?view=collab&talent=<id>` puts one talent in the middle. Component:
[`CollabEgo.tsx`](../src/components/CollabEgo/CollabEgo.tsx); geometry in
[`src/domain/collab/ego-map.ts`](../src/domain/collab/ego-map.ts).

- **The partners** are the talent's `collaborators` from `buildTalentProfile`, the
  same list and order as their page, limited to 8. Their counts equal the
  whole-roster graph's edge weights (`ego-map.test.ts` checks every pair in the
  sample data).
- **`buildEgoMap(collaborators)`** places them in a 1000-unit square: nearer, larger
  and with a thicker line the more streams the two shared. The slots are evenly
  spaced, consecutive ranks skip about three-eighths of the way round, and straight
  up is left free for the rings' counts. Rings sit at round counts, never more
  than three (`ringStep`: 641 → 600, 400, 200; 10 → 10, 5). On a phone the
  counts are written under the map instead, because the names above the avatars
  in the upper half would cover them.
- Each line is in the partner's colour at `talentNameColor`'s lightness, and the
  glow round the middle in the chosen talent's colour (UI_SPEC §1.2, approved
  2026-12-04). Names go above the avatar in the upper half and below it in the
  lower half, never towards the middle.
- The component places everything in percentages, so the map scales with its
  column, and renders on the server: each partner is a link to `?talent=<id>`.
  An unknown `?talent=` shows the view as if nobody were chosen.
- **`buildCollabShare(streams)`** counts each year's streams (the year in Japan)
  and the `collab` ones among them — the same test as the graph and the branch
  matrix, which ingestion sets exactly when a stream has two or more participants.

The stream-activity timeline that used to be on this page was removed in #418.

---

## Data flow (Phase 2)

The dashboard page ([`src/app/page.tsx`](../src/app/page.tsx)) is an async React
Server Component that awaits `getDataset()` from
[`src/db/queries.ts`](../src/db/queries.ts), then calls `buildCollaborationGraph`
on the server and passes plain, serializable data to the components.

- Reads are cached with the Next 16 **`use cache`** directive
  (`cacheLife('hours')`, per-entity `cacheTag`), giving ISR-style revalidation.
- Mutations go through Server Actions ([`src/db/actions.ts`](../src/db/actions.ts))
  which invalidate the relevant tag via `updateTag`.

See the [README](../README.md) for local database setup (Docker) and the schema
in [`src/db/schema.ts`](../src/db/schema.ts).

---

## Known limitations

- The timeline axis is **ordinal**, not time-proportional (empty intervals are
  omitted), so a multi-week gap renders as a single step.
- Solo/collab is distinguished by **color** (with a legend); a pattern/texture
  encoding would improve the colorblind experience.
- Graph node labels render only on hover/selection to avoid clutter (the full
  data is always in each node's `aria-label`).

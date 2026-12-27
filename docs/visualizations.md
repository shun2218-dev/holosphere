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

## Collaboration Orbit (removed, #491)

The whole-roster orbital map (`CollaborationGraph`, `computeOrbitalLayout`) was removed
in #491: its lines piled up into a white mass that said little. The graph's builder,
`buildCollaborationGraph` ([`src/domain/graph-build.ts`](../src/domain/graph-build.ts)),
stays: its per-talent `sessionCount` is how the collab view picks whom to suggest
(`src/domain/collab/collab-suggestions.ts`), and its edges pin the ego map's counts
(`ego-map.test.ts`).

## Nobody chosen yet (#491, design B-1)

`/talents?view=collab` with no `?talent=`: the frame of the map below (same rings and
size) with an empty dashed middle that asks who goes there, and round it, with no lines,
up to eight people who did many collabs in the last 30 days. Each is a link that puts them
in the middle. The picker sits beside the map on a PC and below it on a phone. Component:
[`CollabEntry.tsx`](../src/components/CollabEntry/CollabEntry.tsx); places from
`entryPlaces` in [`src/domain/collab/ego-map.ts`](../src/domain/collab/ego-map.ts).

- **Who.** Sessions (#426) in the 30 days up to the newest stream of any kind that was
  imported (the date of the 「取り込み済み」 note), never after now. Most sessions in the
  window, then most sessions up to its end, then id; nobody with none in the window.
  Streams after the window's end (scheduled ones) count in neither number.
- **Order: not a ranking** (`docs/OOUI_MODEL.md` §6.1; owner decision 2026-12-13). The
  count only picks who is shown. They sit in roster order (branch, generation, debut,
  roster file), the first straight up and the rest clockwise, with no counts or ranks.
- **Where from.** The nightly `collab_suggestions` snapshot, or the whole dataset when that
  row is missing, an older version or for another roster. There is no age cutoff: the
  window ends at the data the job saw, so an old row is "as of" its newest stream, like
  the partners, the share and the 「取り込み済み」 note from the same run.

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
- Pages only read. The ingestion endpoints, the nightly jobs and the scripts write;
  see [`ARCHITECTURE.md`](./ARCHITECTURE.md) §1 for which cache tags they refresh.

See [`DEVELOPMENT.md`](./DEVELOPMENT.md#ローカルのデータベースと開発) for local
database setup (Docker) and the schema in [`src/db/schema.ts`](../src/db/schema.ts).

---

## Known limitations

- The timeline axis is **ordinal**, not time-proportional (empty intervals are
  omitted), so a multi-week gap renders as a single step.
- Solo/collab is distinguished by **color** (with a legend); a pattern/texture
  encoding would improve the colorblind experience.
- Graph node labels render only on hover/selection to avoid clutter (the full
  data is always in each node's `aria-label`).

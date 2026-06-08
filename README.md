# HoloSphere

An interactive UI for visualizing Hololive (VTuber) fandom data — a collaboration
network rendered as an **orbital map** and a tag-filterable **stream activity timeline**.

Built with Next.js 16 (App Router + Cache Components), React 19, Tailwind CSS v4,
Vercel Postgres + Drizzle ORM, and TypeScript.

> **New to the visualizations?** See [`docs/visualizations.md`](docs/visualizations.md)
> for a developer spec of the collaboration graph and the activity timeline.

## Architecture

The guiding rule is a hard split between **domain logic** and **presentation**:

| Layer | Location | Responsibility | Tested by |
| --- | --- | --- | --- |
| Domain | `src/domain/` | Pure, framework-free aggregation & geometry (no React, no DOM) | Vitest (`unit`, jsdom) |
| Data (fixture) | `src/data/` | Canonical sample dataset — seeds the DB, feeds tests & Storybook | — |
| Persistence | `src/db/` | Drizzle schema + cached (`use cache`) reads mapping Postgres rows → domain models; Server Action mutations | Vitest (mocked DB) |
| Components | `src/components/` | Thin, accessible SVG/DOM rendering over domain output | Vitest RTL + Storybook play tests |
| Page | `src/app/` | Server-composed dashboard (async RSC fetching from Postgres) | Playwright E2E |

Key domain modules:

- `graph.ts` — `buildCollaborationGraph(talents, streams)` → undirected weighted graph.
- `layout.ts` — `computeOrbitalLayout(graph)` → deterministic concentric-ring positions.
- `timeline.ts` — `buildTimeline` / `filterStreamsByTags` → time-bucketed activity.
- `heatmap.ts` — `buildActivityHeatmap` → weekday × hour-of-day grid (JST).
- `branch-matrix.ts` — `buildBranchCollabMatrix` → cross-branch collaboration matrix.
- `leaderboard.ts` — `buildAirtimeLeaderboard` → talents ranked by hosted airtime.
- `calendar.ts` — `buildCelebrationCalendar` → upcoming birthdays / debut anniversaries.

The homepage (`/`) renders the orbit + timeline; the analytics dashboard
(`/analytics`) composes the four modules above. Both routes share the same
hourly-cached `getDataset()` read — the dashboards add no new database load.

Because all geometry/aggregation is pure and deterministic, it is exhaustively
unit-tested without snapshot fragility.

## Scripts

```bash
npm run dev            # Next dev server
npm run build          # Production build
npm test               # Unit + component tests (Vitest, jsdom)
npm run test:stories   # Storybook story interaction tests (browser)
npm run test:all       # Both Vitest projects
npm run coverage       # Unit coverage
npm run test:e2e       # Playwright E2E (builds + serves on :3100)
npm run lint           # Biome lint + format check (CI gate)
npm run lint:fix       # Biome: apply safe fixes + organize imports
npm run format         # Biome: format in place
npm run storybook      # Storybook dev server on :6006
npm run db:generate    # Generate a Drizzle migration from the schema
npm run db:migrate     # Apply migrations
npm run db:seed        # Seed the DB from the fixture
```

## Linting & formatting

[Biome](https://biomejs.dev) is the linter/formatter (config in
[`biome.json`](biome.json)); `npm run lint` runs in CI ahead of the typecheck.
It is scoped to `src/`, `e2e/`, `.storybook/`, and root config files, and tuned
to the house style (single quotes, semicolons, 2-space, trailing commas).

Two recommended rules are intentionally disabled:

- `style/noNonNullAssertion` — controlled non-null assertions are idiomatic here
  (e.g. reading a `Map` entry just `set` in the same scope).
- `a11y/useSemanticElements` — it flags ARIA roles on `<svg>`/`<g>`, which is the
  correct pattern for the hand-rolled SVG charts. Those charts stay accessible
  via `role="img"` + `aria-label` and a visually-hidden data `<table>`.

## Local database / development

Production uses **Vercel Postgres**. For local development [`compose.yaml`](compose.yaml)
provisions two containers: a **Postgres** database and a self-hosted **n8n**
instance for the ingestion pipeline. A single `docker compose up -d` starts both:

```bash
docker compose up -d     # start Postgres (:5432) and n8n (:5678)
npm run db:migrate       # apply the schema
npm run db:seed          # load the fixture (16 talents / 15 streams)
npm run dev
```

n8n is then reachable at **http://localhost:5678** — use it to build and run the
workflows that POST to the ingestion webhook below. Its workflow data persists in
the `n8n_data` named volume across container restarts.

Create a `.env.local` with the connection string and the ingestion secret:

```bash
POSTGRES_URL=postgres://postgres:postgres@localhost:5432/holosphere
INGEST_API_KEY=replace-with-a-long-random-secret
```

Stop with `docker compose down` (data persists in the named volumes; add `-v` to
wipe it — this destroys **both** the Postgres data and your saved n8n workflows).
On Vercel the app uses the `@vercel/postgres` serverless driver; locally and
in CI it uses `node-postgres` over TCP — both against the same `POSTGRES_URL`.

## Ingestion webhook

`POST /api/ingest` accepts a single structured `Stream` payload from the external
automation tool (n8n). It is protected by a static Bearer token (`INGEST_API_KEY`),
validates the body strictly against the domain model with `zod`, UPSERTs the stream
and its participation edges in one Drizzle transaction, and invalidates the
dashboard's streams cache so the next request reflects the new data.

```bash
curl -X POST http://localhost:3000/api/ingest \
  -H "Authorization: Bearer $INGEST_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "id": "s-100", "title": "Collab Minecraft", "hostId": "pekora",
    "startedAt": "2024-03-04T11:00:00Z", "durationMin": 180, "kind": "collab",
    "participantIds": ["pekora", "marine"], "tags": ["minecraft"]
  }'
```

Responses: `200` on success, `401` unauthorized, `400` malformed JSON,
`422` schema validation failure.

## Git workflow

`main` and `develop` are protected: **direct pushes are prohibited** — all changes
land via a reviewed Pull Request from a feature branch.

> This repo is private, where GitHub server-side rulesets require Pro. The rule is
> therefore enforced locally by a tracked `pre-push` hook. After cloning, run:
>
> ```bash
> bash scripts/setup-hooks.sh   # sets core.hooksPath=.githooks
> ```

Flow: `feat/*` branch → PR into `develop` → review → squash-merge.

CI (`.github/workflows/ci.yml`) runs typecheck, unit/component tests, Storybook
story tests, the production build, and Playwright E2E on every PR.

## Known limitations

- **Timeline axis is ordinal, not time-proportional.** Empty intervals are
  omitted, so a multi-week gap renders as a single step. This favors showing
  observed activity densely; a proportional axis is future work.
- **Solo/collab is distinguished by color** (with a legend). A pattern/texture
  encoding would improve the colorblind experience.
- **Graph node labels** render only on hover/selection to avoid clutter, so they
  are not always visible to sighted users (the full data is in each node's
  `aria-label`).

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
npm run storybook      # Storybook dev server on :6006
npm run db:generate    # Generate a Drizzle migration from the schema
npm run db:migrate     # Apply migrations
npm run db:seed        # Seed the DB from the fixture
```

## Local database

Production uses **Vercel Postgres**. For local development a Postgres container is
provided via [`compose.yaml`](compose.yaml):

```bash
docker compose up -d     # start Postgres on :5432
npm run db:migrate       # apply the schema
npm run db:seed          # load the fixture (16 talents / 15 streams)
npm run dev
```

Create a `.env.local` with the connection string:

```bash
POSTGRES_URL=postgres://postgres:postgres@localhost:5432/holosphere
```

Stop with `docker compose down` (data persists in a named volume; add `-v` to wipe
it). On Vercel the app uses the `@vercel/postgres` serverless driver; locally and
in CI it uses `node-postgres` over TCP — both against the same `POSTGRES_URL`.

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

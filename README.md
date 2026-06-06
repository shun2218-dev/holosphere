# HoloSphere

An interactive UI for visualizing Hololive (VTuber) fandom data — a collaboration
network rendered as an **orbital map** and a tag-filterable **stream activity timeline**.

Built with Next.js 16 (App Router), React 19, Tailwind CSS v4, and TypeScript.

## Architecture

The guiding rule is a hard split between **domain logic** and **presentation**:

| Layer | Location | Responsibility | Tested by |
| --- | --- | --- | --- |
| Domain | `src/domain/` | Pure, framework-free aggregation & geometry (no React, no DOM) | Vitest (`unit`, jsdom) |
| Data | `src/data/` | Sample dataset (talents + streams) | — |
| Components | `src/components/` | Thin, accessible SVG/DOM rendering over domain output | Vitest RTL + Storybook play tests |
| Page | `src/app/` | Server-composed dashboard | Playwright E2E |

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
```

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

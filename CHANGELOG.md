# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

Release flow: changes accumulate under **Unreleased** as they merge into
`develop`; cutting a release moves them under a new version heading on the
`release/vX.Y.Z` branch (see “Release flow” in the README).

## [Unreleased]

## [1.0.2] - 2026-06-12

### Fixed

- Hydration mismatch on every page with the stream timeline: the tag filter
  chips were ordered with `localeCompare`, which collates Japanese tags
  differently per runtime locale (en server vs ja browser), so the server and
  client rendered the chips in different orders and React logged a hydration
  error in the console on each visit. Tag ordering is now plain code-point
  sort — identical in every runtime. Surfaced only once real Japanese tags
  entered the dataset (the ASCII-only fixture collated identically).

## [1.0.1] - 2026-06-12

### Added

- `copy-local-to-prod.ts` operator script: batched UPSERT copy of the locally
  backfilled data (talents/streams/participants/tag aliases/failure markers)
  into production — re-runnable, fixture streams excluded by default, safe to
  run alongside the incremental scheduler.

### Changed

- The backfill CLI's all-roster sweep now processes channels with the fewest
  already-ingested streams first (was: roster order), so a run interrupted by
  the Gemini daily quota resumes on the unfinished tail instead of re-walking
  completed channels' full histories.

### Fixed

- Client components no longer receive raw stream rows as props — at ~70k
  streams those serialized rows bloated the prerendered home page to ~26MB
  (and the whole build output to ~1GB), crashing Vercel's single-worker build
  with `RangeError: Invalid string length` and weighing down every visit. The
  heatmap, category trends, branch matrix, and leaderboard now receive small
  server-built aggregates; the tag-filterable timeline receives a packed
  per-stream projection (`packTimelineStreams`) instead of full rows.
- Per-talent analytics pages are no longer prerendered (~150 paths whose cost
  scaled with both roster and dataset — and whose accumulated output still
  tripped the single-worker string limit). They render on demand under a
  Suspense shell and cache on the same hourly window; the build went from
  ~100s (or crashing on Vercel) to ~13s.

## [1.0.0] - 2026-06-11

First production release: the full fan dashboard plus a fully automated,
self-healing data ingestion pipeline.

### Dashboard

- Orbital collaboration map — talents on deterministic concentric rings with
  weighted talent⇄talent edges, branch/talent filters, and a first-visit guide.
- Stream activity timeline with exact-match tag filter chips and adaptive
  day/week granularity.
- Analytics dashboard (`/analytics`): activity heatmap (weekday × hour, JST),
  cross-branch collaboration matrix, airtime leaderboard, stacked category
  trends, upcoming celebrations timeline, and per-talent drill-down profiles.
- App Router internationalization (English / Japanese) with hreflang and a
  localized error boundary.

### Data & persistence

- Normalized Postgres schema (Drizzle): `talents` (74-talent roster across
  JP/DEV_IS/EN/ID), `streams`, `stream_participants`, `tag_aliases`,
  `ingestion_failures`; collaboration edges are always derived, never stored.
- Cached read layer (Cache Components `use cache`) with tag-based
  invalidation; admin Server Action mutations.
- Deterministic database-level tag normalization pipeline with a persisted,
  auditable alias map (spelling variants collapse to one canonical tag).

### Ingestion pipeline

- Secure ingestion webhook (`POST /api/ingest`, Bearer-authed, strict zod
  validation, transactional UPSERT).
- Historical backfill CLI (`seed-historical.ts`): full-history paging, dedup
  gate (never re-pay Gemini), retry/backoff, quota fail-fast, concurrency.
- Hybrid incremental endpoints: `GET /api/ingestion/channels` (registry) +
  `POST /api/ingestion/poll` (per-channel RSS → dedup → hydrate → Gemini
  extract → validate → upsert → cache revalidation, capped per call).
- **Production scheduler**: GitHub Actions cron every 20 minutes polls all
  channels sequentially, aggregates per-run summaries, and fails loudly on
  failure-threshold breaches; weekly catch-up sweep reconciles gaps older than
  the RSS window and checks scheduler liveness.
- Gemini safety-block hardening: candidate-level `finishReason` detection and
  a non-deterministic-block retry ladder (full → description-stripped → plain
  re-attempts) plus `BLOCK_NONE` safety settings.
- Quarantine dead-letter (`ingestion_failures`): persistently content-blocked
  videos stop being re-polled after 5 failures; manual-override CLI
  (`ingest-video-override.ts`) force-ingests without Gemini and clears the
  marker.

### Tooling & CI

- CI gate (GitHub Actions): Biome lint/format, typecheck, Vitest unit +
  Storybook story tests, production build, Playwright E2E against a real
  Postgres service container.
- Local dev environment via Docker Compose (Postgres + self-hosted n8n);
  `ENV_FILE` switching for local-vs-production CLI runs.

[Unreleased]: https://github.com/shun2218-dev/holosphere/compare/v1.0.2...HEAD
[1.0.2]: https://github.com/shun2218-dev/holosphere/releases/tag/v1.0.2
[1.0.1]: https://github.com/shun2218-dev/holosphere/releases/tag/v1.0.1
[1.0.0]: https://github.com/shun2218-dev/holosphere/releases/tag/v1.0.0

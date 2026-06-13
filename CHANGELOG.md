# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

Release flow: changes accumulate under **Unreleased** as they merge into
`develop`; cutting a release moves them under a new version heading on the
`release/vX.Y.Z` branch (see “Release flow” in the README).

## [Unreleased]

## [1.4.0] - 2026-06-13

### Added

- **Phase 2 (first half) — metrics time-series with delta-on-change.** A new
  append-only `video_stats_history` table (migration `0009`) records engagement
  counts over time so the dashboard can derive View Velocity and trend charts
  (`docs/YOUTUBE_ANALYTICS_SPEC.md` §4.2 / §5.1). It is **separate** from
  `video_stats` so the hot latest-read never pays for history growth.
  - **Delta-on-change writes:** the metrics sweep (`src/scripts/refresh-metrics.ts`)
    now reads the existing `video_stats` snapshot *before* the UPSERT and appends a
    history row **only when a count actually changed** (or the video is new), then
    UPSERTs `video_stats` — both in **one transaction**. A single `fetchedAt` is
    reused as `captured_at` so a snapshot and its history row agree on "as of when".
    This is the lever that keeps the table bounded: finished/plateaued streams stop
    generating rows almost immediately. Local validation: across repeated sweeps,
    84 of 100 videos appended nothing — 25 history rows where a naive append-always
    would have written 500.
  - **Null-safe comparison:** hideable counts are compared via a pure, unit-tested
    `statsChanged` predicate (`src/scripts/_metrics-delta.ts`) — `null` vs `null`
    is unchanged (no spurious row), `null` ↔ a number is a real change, and a real
    `0` is never confused with a hidden `null`.
  - **No extra YouTube quota:** history is DB I/O only (same one `videos.list` per
    batch). The sweep gained an optional `MAX_BATCHES=N` cap (default unlimited) plus
    a deterministic `ORDER BY id` for quota-frugal local smoke tests.

### Changed

- The composite primary key `(video_id, captured_at)` on `video_stats_history` is a
  leading-`video_id` btree, so it already backs the newest-first per-video range
  scan View Velocity needs — the corrected `refresh-metrics.ts` header now documents
  the real sweep cost (~6.7k units/day for the ~83.5k-stream dataset, not ~800).

### Removed

- **Redundant `video_stats_history_video_idx` index** (migration `0010`). It was on
  `(video_id, captured_at)` — identical columns and order to the composite primary
  key — so it added INSERT/storage cost for no read benefit. Dropped; the table doc
  comment now explains why the PK alone suffices.

## [1.3.0] - 2026-06-13

### Added

- **Phase 1 — YouTube metrics snapshot pipeline.** A scheduled background sweep
  now records the latest engagement counts (views / likes / comments) for every
  stream into a new `video_stats` table, laying the data foundation for time-series
  analytics. All fetching stays off the request path and obeys
  `docs/YOUTUBE_API_RULES.md` — pages still read only the database.
  - New `video_stats` table (migration `0008`): `video_id` (primary key, FK →
    `streams.id` `ON DELETE CASCADE`), nullable `view_count` / `like_count` /
    `comment_count` (`bigint`), and a `fetched_at` "data as of" timestamp set on
    every UPSERT. Like/comment counts are nullable because uploaders can hide them
    — they are persisted as `NULL`, never coerced to `0`.
  - `fetchVideoStats()` added to the shared YouTube client
    (`src/ingestion/youtube.ts`): a single `videos.list?part=statistics` call (1
    quota unit) hydrates up to 50 ids, with results reconciled by id so
    deleted/private videos are simply absent from the response. `search.list` (100
    units) is never used. Unit-tested.
  - `src/scripts/refresh-metrics.ts`: reads every `streams.id`, chunks to ≤50,
    fetches stats via the shared client, and idempotently UPSERTs each batch into
    `video_stats` keyed on `video_id` (safe to re-run / overlap). It aborts the
    sweep on a hard quota/rate stop (403 `quotaExceeded` / hard-cap 429) and fails
    loudly on threshold breaches (quota exhausted / DB rejects / repeated HTTP
    failures), mirroring the incremental-ingest job. A full sweep costs
    `ceil(N / 50)` quota units.
  - `.github/workflows/refresh-metrics.yml`: a GitHub Actions cron (every 6 hours)
    that runs the sweep against the production database, with per-run alert
    thresholds that fail the job on breach. Scheduled workflows only fire from the
    default branch, so the job begins accumulating data once this release reaches
    `main`.

## [1.2.0] - 2026-06-13

### Security

- **Storybook is now gated behind HTTP Basic Auth.** The static Storybook under
  `/storybook` (and every asset it serves from `public/storybook/**`) requires
  authentication, enforced in the single project proxy (`src/proxy.ts`) *ahead*
  of locale routing so Storybook URLs are never rewritten to a locale prefix and
  the gate cannot be bypassed by deep-linking an asset. Credentials are supplied
  entirely through environment variables (none are committed), compared in
  constant time, and the gate **fails closed in production** when they are unset;
  it opens only in fully-unconfigured local dev, and partial configuration also
  fails closed. The `401` challenge and gated assets are served `no-store`. The
  generated `public/storybook` build artifact is now gitignored.
- The constant-time credential comparison is now a single shared helper
  (`src/security/timing-safe-equal.ts`); the ingestion Bearer-auth check reuses
  it instead of keeping its own copy.

### Changed

- **Talent Detail page performance:** rendering one talent's page no longer loads
  the entire `streams` table (every stream of every talent) and re-derives over
  it. A new scoped, cached read (`getTalentPageData(talentId, locale)`) fetches
  only the subject talent, its hosted and participated streams (via existing
  indexes), and the referenced collaborators, then returns the derived profile
  and prebuilt category trends — provably equivalent to the previous
  whole-dataset derivation. This removes a whole-table read across the network
  from Neon on every cold serverless render, the dominant cost of the slow page.
  Cached with `use cache` + `cacheLife('hours')`, keyed per `(talent, locale)`,
  and tagged so existing ingestion `revalidateTag` invalidation still busts it.
- **Celebration calendar avatars** no longer render the talent-initial glyph on
  the avatar chips or timeline markers — the chips are already colour-coded — and
  the now-unused initial/contrast helpers were removed.
- The operator DB scripts (`copy-local-to-prod`, `copy-prod-to-local`,
  `backfill-name-jp`) now share a single `src/scripts/_db-env.ts` helper
  (`isLocalHost`, `urlFromEnvFile`, `describe`, `assertLocalTarget`) instead of
  re-implementing env parsing and the local-write-target guard inline. No
  behavior change; the local-host predicate is now unit-tested.
- Documentation refresh: an architecture audit, the normative YouTube Data API
  quota rules for agents (`docs/YOUTUBE_API_RULES.md`), and a UX strategy doc,
  laying the groundwork for the upcoming data-pipeline work.

### Fixed

- **Mobile responsiveness pass across the dashboard.** The airtime leaderboard no
  longer overflows its card — the name column and row gaps shrink on small
  screens so the airtime bar keeps its width. Pages, cards, titles, and section
  gaps now use responsive padding and sizing, the top navigation tightens its
  spacing so the brand, tabs, and language switcher fit on narrow screens, and
  the celebration calendar clips its decorative hover tooltips so they no longer
  force a horizontal scrollbar. Tailwind utilities only; no new dependencies.

## [1.1.0] - 2026-06-13

### Added

- Japanese talent names: each roster member now carries a `name_jp`, and the
  dashboard renders it whenever the active locale is `ja` — collaboration orbit,
  airtime leaderboard, celebration calendar, and per-talent ("oshi") pages.
  Members without a Japanese rendering (e.g. AZKi, IRyS) fall back to the English
  name. The display name is resolved once on the server, after the cached read,
  so the pure domain layer and the client components stay locale-agnostic.
- `backfill-name-jp.ts` operator script: idempotent, UPDATE-only backfill of
  `talents.name_jp` from the canonical roster (no DELETE/INSERT), with a
  `--dry-run`. Populates the column after the migration without touching any
  other data.
- `copy-prod-to-local.ts` operator script: guarded production→local restore that
  reads production read-only and refuses any non-local write target.

### Changed

- `talents` gains a nullable `name_jp` column (migration `0007`). Additive and
  nullable, so a deploy is never coupled to the migration landing first; absent
  values fall back to the English name.

### Security

- The database seed (`seed.ts`) now refuses to run against anything but a local
  database: it aborts before opening a connection when `NODE_ENV=production` or
  the configured Postgres host is non-local. The seed wipes tables before
  repopulating, so this guard prevents it from ever destroying production data.
  The check is unit-tested.

### Removed

- The `db:seed:prod` npm script, which pointed the destructive seed at the
  production database. Production data is maintained with the non-destructive
  operator scripts (`backfill-name-jp.ts`, `copy-local-to-prod.ts`) instead.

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

[Unreleased]: https://github.com/shun2218-dev/holosphere/compare/v1.4.0...HEAD
[1.4.0]: https://github.com/shun2218-dev/holosphere/releases/tag/v1.4.0
[1.3.0]: https://github.com/shun2218-dev/holosphere/releases/tag/v1.3.0
[1.2.0]: https://github.com/shun2218-dev/holosphere/releases/tag/v1.2.0
[1.1.0]: https://github.com/shun2218-dev/holosphere/releases/tag/v1.1.0
[1.0.2]: https://github.com/shun2218-dev/holosphere/releases/tag/v1.0.2
[1.0.1]: https://github.com/shun2218-dev/holosphere/releases/tag/v1.0.1
[1.0.0]: https://github.com/shun2218-dev/holosphere/releases/tag/v1.0.0

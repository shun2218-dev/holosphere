# HoloSphere — Architecture & Performance Strategy

_Status: living document · Audience: contributors (human + AI agents) · Last updated: 2026-11-30_

This document is the architectural baseline for the **Performance Optimization,
Analytics Expansion, and UX Strategy** phase. It records:

1. [System overview](#1-system-overview)
2. [Talent Detail page — current data flow](#2-talent-detail-page--current-data-flow)
3. [Performance audit — why it is slow in production](#3-performance-audit--why-it-is-slow-in-production)
4. [Proposed fix — ISR + per-talent cache scoping (no build-time cost)](#4-proposed-fix--isr--per-talent-cache-scoping)
5. [Storybook hosting + Basic Auth (Next.js Proxy)](#5-storybook-hosting--basic-auth)
6. [Scheduled jobs for DB metric updates](#6-scheduled-jobs-for-db-metric-updates)

> **Scope note.** §1, §2 and §4.5.1 describe the current code (v1.22.0). The rest of
> §3–§6 is the June 2026 audit and design. Each of those sections starts with a status
> note saying what has shipped. Per [`AGENTS.md`](../AGENTS.md), this repo runs **Next.js 16** (with its
> renamed and reworked APIs); any implementer **must** read the relevant guide in
> `node_modules/next/dist/docs/` before writing code.

Related reading: [`docs/incremental-ingestion-design.md`](./incremental-ingestion-design.md),
[`docs/visualizations.md`](./visualizations.md), [`docs/WORKFLOW_RULES.md`](./WORKFLOW_RULES.md),
[`docs/YOUTUBE_API_RULES.md`](./YOUTUBE_API_RULES.md), [`docs/UX_STRATEGY.md`](./UX_STRATEGY.md).

---

## 1. System overview

| Layer | Location | Responsibility |
| --- | --- | --- |
| **Pure domain** | `src/domain/*` | Framework-free derivations (such as graph, timeline, talent profile and theme, song grouping and search). No I/O. |
| **Persistence (schema)** | `src/db/schema.ts` + `drizzle/*.sql` | Drizzle schema. Core: `talents`, `streams`, `stream_participants`, `tag_aliases`, `ingestion_failures`. Metrics: `video_stats`, `video_stats_history`, `channel_stats_history`. Built by the nightly job: `talent_milestones`, `talent_devotion`, `talent_replay`, `talent_growth`, `music_songs`, `analytics_snapshots`. `talent_terms` is no longer written or read (#394) and stays only until a later release drops it. |
| **Cached read layer** | `src/db/queries.ts`, `src/db/music-pages.ts` | The `use cache` reads: the roster, all streams, the music catalog, per-talent reads and nightly rollups. `getDataset()` just combines `getTalents()` and `getStreams()`. `music-pages.ts` cuts out what one song's, talent's or branch's page needs of the music catalog (§3.4). |
| **DB driver** | `src/db/client.ts` | `@vercel/postgres` (serverless, on Vercel) vs `node-postgres` (TCP, local/CI). Same Neon Postgres database. |
| **Ingestion** | `src/ingestion/*`, `src/app/api/ingest*`, `src/scripts/*` | YouTube + Gemini pipeline; webhook, per-channel poll, backfill CLI. See the ingestion design doc. |
| **Pages** | `src/app/[lang]/*` | Locale-prefixed App Router routes. Home (`/[lang]`); talents (`/talents`, with `?view=collab` and `?view=activity`); a talent (`/talents/[talentId]`) and their music (`…/music`); music (`/music`); songs (`/music/songs`, `/music/songs/[songKey]`); tags (`/tags`, `/tags/[tag]`); a branch (`/branches/[branch]`). `/analytics`, `/orbit`, `/analytics/[talentId]` and `/music/talents/[talentId]` only redirect. |
| **Proxy** | `src/proxy.ts` | Next.js 16 "Proxy" (renamed Middleware). It checks Basic Auth for `/storybook`, sends the 308 for `/music/talents/[talentId]`, and handles locale redirects. |
| **Cron / schedulers** | `.github/workflows/*`, `infra/aws/*.yaml`, `scripts/jobs/*` | GitHub Actions has workflows for ingestion (`incremental-ingest.yml` every 2h, `catchup-sweep.yml` weekly) and the metrics/analytics sweeps (`refresh-metrics.yml` every 12h, `refresh-analytics.yml` nightly, `normalize-tags.yml` weekly). All five of these workflows are now disabled. Since 2026-12-02, metrics and analytics run on AWS (EventBridge Scheduler → CodeBuild) instead, and incremental ingest has run there every 2 hours since 2026-12-04; catch-up and normalize tags are off there too. AWS takes over one job at a time, once the operator turns it on (§6). `setlist-check.yml` (weekly, #533) stays on GitHub: it reads the official site's event pages and opens Issues, and never touches the database or YouTube. Vercel Cron is **not** used (Hobby plan = once/day max). |

**One channel for two talents (#532).** Fuwawa and Mococo share one YouTube channel.
`src/data/shared-channel.ts` decides whose each video is (hand-kept list, then strict title
marks, then both). A video of both is hosted by Fuwawa with both as participants; a solo
video is hosted by its talent without the other one. Ingestion and
`repair-shared-channel.ts` use the same rule, and there is no extra column.
Per-talent reads and jobs ask `isOwnVideo` / `videoOwnerIds` (in SQL, `src/db/own-streams.ts`),
not `host_id` alone. Totals over videos never do, so each video counts once there.
They are not each other's collab partner (`channelPartnerOf`, #541). Both the live builder
(`buildTalentProfile`) and the reader of the stored `collab_egos` row leave the other one
out, so a row from before #541 reads the same as a new one.

Key configuration facts:

- `next.config.ts` enables **`cacheComponents: true`** — i.e. the `use cache`
  directive + Partial Prerendering (PPR). The `runtime` route-segment config is
  **not allowed** under Cache Components.
- `next.config.ts` also sends unknown URLs to a 404 (#316). An `afterFiles` rewrite
  sends any first segment that is not a locale or `_next` to `/en/missing`, if the
  proxy didn't already redirect it (`/xx` goes to `/en/xx` or `/ja/xx`) and unless it is a real
  file or a route with a static path, as every API route has. A dynamic route
  outside `[lang]` would need its own exclusion. A `fallback` rewrite sends `/{lang}/…` URLs that
  match no route to `/[lang]/missing`, which shows the designed `not-found.tsx`.
  Don't rewrite to `/_not-found`: Vercel serves that static page with status 200, while
  `next start` returns 404, so local and CI tests can't catch it.
  Don't rely on `notFound()` in the root `[lang]/layout.tsx`: it returns a 500,
  because Next renders `[lang]/not-found.tsx` inside the same layout.
- `next.config.ts` also sets the response headers, from `src/security/response-headers.ts`
  (#562): no sniffing, no framing, a short referrer for other sites, unused browser features
  off, and a CSP for framing, the base address, plugins and forms. `/storybook` may be framed
  by the site itself, because Storybook shows stories in a frame. The two rules never match
  the same address. Vercel adds HSTS.
- Cache tags live in `src/db/tags.ts`: `TALENTS_TAG`, `STREAMS_TAG`, `ANALYTICS_TAG`,
  `MUSIC_TAG` and `talentTag(id)`. The ingestion endpoints revalidate only `STREAMS_TAG`,
  and `POST /api/revalidate-analytics` only `ANALYTICS_TAG`. Nothing revalidates
  `TALENTS_TAG`, `MUSIC_TAG` or `talentTag(id)` yet. Reads also refresh on their `cacheLife('hours')` schedule.
  `sync-roster.ts` writes to the database directly and can't revalidate anything. See
  [`ROSTER_SYNC.md`](./ROSTER_SYNC.md).
- `src/db/client.ts` `server-only` import keeps DB credentials/queries out of any
  client bundle.

---

## 2. Talent Detail page — current data flow

**Route:** `/{lang}/talents/{talentId}` —
[`src/app/[lang]/talents/[talentId]/page.tsx`](../src/app/%5Blang%5D/talents/%5BtalentId%5D/page.tsx)

```
GET /en/talents/pekora
  │
  ├─ proxy (src/proxy.ts)         locale already present → pass through
  ├─ generateMetadata             getTalentPageData() + getTalentMilestones()
  │
  └─ TalentAnalyticsPage          Server Component, checks the id, renders <PageSuspense>
      └─ TalentAnalytics (async)  request-bound: reads params.talentId
          ├─ getTalents()                   the roster; an unknown id stops here (notFound)
          ├─ Promise.all, for the top of the page:
          │    getTalentPageData(id, locale)  profile, category trends, direction
          │    getTalentMusic(id)             the songs and pictures to show
          │    getTalentRecentStreams(id)     a picture for someone without music
          └─ further down, read side by side:
               recent videos, replay, milestones, growth, devotion, most-loved video
```

Every read above is a `use cache` read in `src/db/queries.ts` (`cacheLife('hours')`), and all
but the roster are per talent. `getTalentPageData()`, `getTalentMusic()` and
`getTalentRecentStreams()` read `streams`, so ingestion's `STREAMS_TAG` covers them.
`getTalentMusic()` returns only that talent's songs, but the database may check every music
video to find them. Replay, milestones, growth and devotion each read a nightly
table. `getTalentPageData()` caches finished results, not stream rows. It reads the streams
the talent hosted, then only the other streams they took part in, so it never reads a stream
twice. It leaves out titles and descriptions, which nothing it builds uses (#289).

Decisions the page keeps:

- **One talent in `generateStaticParams`, not the roster** ([`page.tsx`](../src/app/%5Blang%5D/talents/%5BtalentId%5D/page.tsx),
  [`sample-params.ts`](../src/app/%5Blang%5D/talents/sample-params.ts)).
  Prerendering ~150 param paths (roster × locales) re-derived aggregates over every
  stream per path and **overflowed V8's string limit** on Vercel's single-worker
  build. Dropping SSG cut per-talent build time (~100s → ~13s; see `CHANGELOG` 1.0.1).
  The single entry (#284) is there so the page may read `params` outside
  `<Suspense>`: Cache Components allows that only when `generateStaticParams`
  returns at least one entry. Every other talent is still rendered on its first request.
- **An unknown id is a real 404.** The page checks the id against the cached roster
  before its `<Suspense>` boundary. A `notFound()` under `<Suspense>`, or under a
  `loading.tsx`, comes after the response has started, so its status stays 200 (#284).
  For an unknown id, `generateMetadata` calls `notFound()` and the page returns the
  not-found view. Both set a 404, but a `notFound()` from the page makes Next prerender
  an empty document that only JavaScript fills in (seen in 16.5.3; `missing/page.tsx`).
  The music sub-view, the pair page, the branch page and the song hub do the same.
- **Request-bound data under `<Suspense>`.** The data-bearing work lives under a
  Suspense boundary, because it waits for the request (`connection()`, for "today"):
  the page ships the site header and streams the talent content. Every page uses the same
  boundary, `PageSuspense`, once: [`UI_SPEC.md`](./UI_SPEC.md) §1.7 (#618).
- **No N+1 queries.** Each read runs a small, fixed number of queries. Participants are
  loaded with their streams.
- **Lean client payload.** Client components receive small
  pre-built aggregates, not raw rows (see `CHANGELOG` 1.0.1 — the ~26 MB payload fix).

---

## 3. Performance audit — why it is slow in production

> **Status: a record of the June 2026 audit.** "Now" in this section means the page before
> §4 shipped, when its address was `/analytics/{talentId}`. §3.2 is still relevant
> wherever pages rely on runtime `use cache`. For the current page, see §2.

> **Symptom (operator):** the Talent Detail page is fast locally but slow in
> production. SSG was abandoned because it made Vercel builds unacceptably long.

The slowness is **not** N+1 queries and **not** missing indexes
(`streams_host_id_idx` and `stream_participants_talent_id_idx` already exist). There
are two compounding structural causes.

### 3.1 Root cause A — the cached unit is the *entire* dataset

`getStreams()` ([`queries.ts:39`](../src/db/queries.ts)) loads **every stream of every
talent** (with participants) on the way to rendering **one** talent's page. To draw
`/analytics/pekora`, the request fetches, deserializes, and walks the whole `streams`
table, then `buildTalentProfile` + three `buildCategoryTrends` passes run over that
full array — even though the page only needs:

- the one `talent` row,
- that talent's **hosted** streams,
- the streams that talent **participated** in (for collaborators), and
- the small set of **collaborator** talent rows.

`getTalents()` / `getStreams()` are shared by the orbit page and the dashboard too, so a
single giant cache entry is reused everywhere. That is convenient, but it means the
*per-talent* page pays whole-table cost on every cache miss, and even a cache **hit**
must deserialize the large blob and re-run the derivations.

### 3.2 Root cause B — serverless `use cache` does not persist across requests

This is the crux of *fast-locally / slow-in-production*. Per the Next.js 16 docs
(`node_modules/next/dist/docs/app/api-reference/directives/use-cache.md`,
"Runtime caching considerations"):

| Environment | Runtime `use cache` behavior |
| --- | --- |
| **Serverless** (Vercel) | "Cache entries typically **don't persist across requests** (each request can be a different instance), or during revalidation. Build-time caching works normally." |
| **Self-hosted / local** (`next dev`/`next start`) | "Cache entries **persist across requests**." |

The Talent Detail data is filled **at request time** (request-bound `params` under
`<Suspense>`, no `generateStaticParams`), so it is a **runtime** cache fill, not a
build-time prerender. Therefore on Vercel:

- **Local (`next dev`/`start`):** one long-lived Node process keeps the in-memory `use
  cache` entry warm across requests, **and** Postgres is on `localhost` (sub-millisecond).
  Even a miss is cheap → the page feels instant. ✅
- **Production (Vercel serverless):** a cold/!warm function instance re-executes
  `getTalents()` + `getStreams()`, pulling the **entire** `streams` table across the
  network from Neon via the `@vercel/postgres` HTTP/WebSocket driver. Large result
  transfer + network round-trips + full re-derivation → slow first byte. ❌

In short: **a whole-table read that is invisible on localhost becomes the dominant
cost the moment it crosses the network on every cold serverless invocation.**

### 3.3 Why not just go back to SSG?

`generateStaticParams` would make production reads fast, but it reintroduces the exact
build-time blow-up that was deliberately removed (per-path re-derivation, V8 string
overflow, ~100s builds). The goal is **short builds *and* fast prod loads** — so the
fix must live at request time + cache, not at build time.

### 3.4 A saved page holds every cached read it makes (#697)

When Vercel saves a page that is partly prerendered, Next puts the result of each `use cache`
call the page made next to it (the "resume data cache"), so the rest of the page can be
rendered later without reading again. A song's page read the whole music catalog, so each
of the thousands of song pages was saved with all ~5,500 videos: about 950 KB, more than
once per page. In December 2026 that was most of 1.4 million write units, against 200,000
on the free plan.

A `use cache` call made **inside another** `use cache` function isn't saved, only the outer
result is. So:

- A page with a param (`[songKey]`, `[talentId]`, `[branch]`) must not call
  `getMusicCatalog()`, `getStreams()` or `getDataset()` before it waits for the request. Add
  a read to `src/db/music-pages.ts` that returns only what the page needs.
- Don't move a big read to after the request instead. Vercel hardly reuses a `use cache` result
  made while answering a request, so every visit pays for it: the list of songs went from 0.5 to
  over 1 second (#706). Let the nightly job store what the page needs.
- To check a page's size, build with a database of real size and look at its `.meta` file
  in `.next/server/app`. The saved data is in there. Only the pages in
  `generateStaticParams` are written, and the song page's entry is a 404, so put a real
  song there for the check.

---

## 4. Proposed fix — ISR + per-talent cache scoping

> **Status.** Levers 1–3 and 5b have shipped. Lever 4 is partial: reads carry
> `talentTag(id)`, but nothing revalidates it, so ingestion still uses `STREAMS_TAG`.
> Lever 5 (`use cache: remote`) isn't used. Home doesn't read the full dataset, and
> `/analytics` only redirects; §4.5.1 lists the pages that do.

**Goal:** keep build times flat (no new prerendered paths) while making each cold
production request cheap. Five levers, in priority order.

> On the operator's "ISR + `unstable_cache`" framing: under Cache Components,
> `use cache` + `cacheLife` **is** the modern ISR mechanism and is already in use.
> `unstable_cache` is the legacy API and should **not** be reintroduced here. The
> levers below refine *what* and *how* we cache, not the mechanism.

### 4.1 Lever 1 — a per-talent, scoped cached read (primary fix)

Add a cached function keyed by `talentId` whose SQL is **scoped to that talent**, so
even a cold serverless miss reads a small result set instead of the whole table.

```ts
// src/db/queries.ts  (illustrative — verify Drizzle/Next 16 APIs before implementing)
export async function getTalentPageData(talentId: string): Promise<TalentPageData> {
  'use cache';
  cacheLife('hours');
  // use cache keys on the talentId argument → one small entry per talent
  cacheTag(STREAMS_TAG, TALENTS_TAG, talentTag(talentId));

  // 1. the talent row
  // 2. hosted streams        WHERE host_id = talentId           (uses streams_host_id_idx)
  // 3. other streams they were in  via stream_participants      (uses stream_participants_talent_id_idx)
  // 4. only the collaborator talent rows referenced above (small IN (...) set)
  // → return the *derived* profile + per-granularity trends, already aggregated.
}
```

Why this works:

- **`use cache` cache keys include serialized arguments**
  (`use-cache.md` → "Cache keys"), so `getTalentPageData('pekora')` and
  `getTalentPageData('marine')` are **separate, small** cache entries.
- A cold miss now reads **one talent's rows** over the network, not the world.
- Both supporting indexes already exist; no schema change required for the read path.

### 4.2 Lever 2 — cache the *derived* result, not raw rows

Move `buildTalentProfile` + `buildCategoryTrends` **inside** the cached scope and return
the finished, small profile object. A cache hit then returns kilobytes of ready-to-render
data with **zero** re-derivation, instead of a multi-megabyte row dump that must be walked
again. (The docs explicitly recommend "Return only the necessary data to keep cache size
minimal.")

### 4.3 Lever 3 — explicit, intentional `cacheLife`

Keep `cacheLife('hours')` (stale 5 min · revalidate 1 h · expire 1 day) — data changes a
few times a day via ingestion, so an hourly ISR window is right and is **not** a
"short-lived" cache, so it stays eligible for prerendering/static optimization where
applicable. Avoid sub-5-minute profiles (`seconds`) on these reads: the docs note they
become "dynamic holes" excluded from prerenders.

### 4.4 Lever 4 — precise, per-talent invalidation

Add a `talentTag(id)` helper alongside `TALENTS_TAG`/`STREAMS_TAG` in
[`src/db/tags.ts`](../src/db/tags.ts). When ingestion upserts a stream, revalidate the
affected talents' tags (host + participants) in addition to (or instead of) the coarse
`STREAMS_TAG`, so one new stream busts only the relevant talent pages rather than every
cached read. Wire this into
[`src/app/api/ingest/route.ts`](../src/app/api/ingest/route.ts) and
[`src/app/api/ingestion/poll/route.ts`](../src/app/api/ingestion/poll/route.ts), which
already call `revalidateTag`.

### 4.5 Lever 5 (optional) — `use cache: remote` for cross-invocation persistence

If, after Levers 1–2, the dashboard's *dataset-level* reads (home + `/analytics`, which
genuinely need the full dataset) are still re-reading Neon too often on serverless, adopt
`use cache: remote` (see `node_modules/next/dist/docs/app/api-reference/directives/use-cache-remote.md`)
with a dedicated cache handler (e.g. Vercel KV / Redis) so entries persist across
function instances. Trade-offs to weigh in the implementation issue: a network round-trip
per cache check + platform storage fees. **This is a secondary lever** — the per-talent
scoping (Lever 1) is what fixes the Talent Detail page.

### 4.5.1 Lever 5b (shipped, #190) — precompute the dataset-level boards nightly

Rather than reach for a remote cache, the **collection** boards stopped needing the
dataset at request time at all. Three aggregations that ran over every stream on every
render — the category trends (`/tags`), the cross-branch matrix and the airtime
leaderboard (`/talents?view=activity`) — are now folded by the nightly job
(`src/scripts/_dashboard.ts`, riding the keyset scan it already performs) and stored as
`analytics_snapshots` rows. Each page read is a single small JSONB row
(`getCategoryTrends` / `getBranchMatrix` / `getAirtimeTotals`), so §3.2's
"cold instance re-reads the whole table" cost disappears for them entirely.

Two properties made this safe rather than a re-implementation risk:

- **Equivalence is tested** (`_dashboard.test.ts`): each accumulator must return exactly
  what its pure request-time builder returns for the same streams.
- **No display fields are stored.** The airtime payload holds talent *ids* and totals; the
  page ranks them against the live, locale-resolved roster, so a rename, a re-color, or a
  different locale is never served from a nightly-frozen copy.

The same issue moved the **talent growth series** off the request path for a different
reason. `getTalentGrowth` was already scoped to one talent (Lever 1), but it read
`video_stats_history` — the only table here that grows without bound — as
`video_id IN (…) ORDER BY captured_at DESC LIMIT 5000`. The PK is
`(video_id, captured_at)`, so an `IN` list cannot yield `captured_at` order from the
index: Postgres fetched every matching row and sorted it. Scoping alone could not bound
that, and the row cap that bounded the *result* is under two sweeps' worth for a talent
with ~3,200 videos, so the 90-day window would have silently shrunk as history deepened.
The nightly job now stores the finished series in `talent_growth` (one row per talent,
migration 0019) — reusing the per-talent history read the Resonance Replay rollup already
performs — and the page reads that row. **The lesson generalizes:** scoping fixes reads
that are large because they cover everyone; only precomputation fixes reads that grow
because the underlying table does.

What a point in that series means (#393). The history has a row only when a count changed,
and a video can be read for the first time partway through the window. The per-talent read
keeps each video's newest 200 rows (all the replay uses) **plus every row in the last 120
days and the last row before them**, so the cap never drops a reading inside the window;
the 120 days bound the extra rows (at two sweeps a day, at most ~240 per video). The job
also gives `buildGrowthSeries` three more inputs:

- **Each video's publish time** (`streams.started_at`). A video's first count is also used
  on the days before its first reading, back to its publish day. An old video read late
  (ingest resumed, or catch-up) therefore
  adds no "views gained"; a video published inside the window adds its first count on its
  publish day, because all of those views came after it went up. If that video was read
  late (ingest was off when it went up), its views up to the first reading all land on
  the publish day's week: the total is right, the week is approximate.
- **The days the sweep measured this talent** (#412, #415). At the end of every run,
  `refresh-metrics.ts` records it in a run log: one `analytics_snapshots` row,
  `metrics_sweeps` (`src/scripts/_sweep-log.ts`; no new table, no migration; no page reads
  it, and `copy-local-to-prod.ts` does not copy it). Each run has its start and finish
  time, whether it was **complete** (it tried every video: no quota/rate stop, no
  `MAX_BATCHES` cap) and the talents it did **not measure**: a batch with one of their
  videos failed (API or database), or none of their videos came back (all private or
  removed). A run counts for the UTC day it finished on. A day is a sweep day for a talent
  when a complete run that measured them finished on it. Each such day from the talent's
  first reading on is a point, so a quiet talent measured daily is not 記録なし; a day the
  sweep did not run (2026-10-25 → 11-29) still has no point and stays 記録なし. From the
  first day of the log on, a day with readings but no such run is **no point either**
  (`sweepDaysOnlyFrom`): its readings count on the next measured day, so a sweep that
  stopped partway does not carry the videos it did not read as unchanged (#412), and a
  week in which the talent's only video was private is 記録なし, not 0 (#415). Before the
  log starts, a day with any `channel_stats_history` row counts, for everyone: every run
  sweeps the channels first and their totals always change, so it is the same "it ran"
  evidence the days with any `video_stats_history` row gave before (#393), from a table
  of ~50 rows a run instead of a scan of the video history. That read stops once the log
  covers the 120 days. No day after the talent's `measuredAt` day is added, so a sweep
  still running when the job reads does not add a flat point for videos it has not read.
  The music boards and the song gains (not per talent) use the days with a complete run.
- **When their videos were last measured**: `max(video_stats.fetched_at)` over their videos,
  stored as `measuredAt`. The page's 「再生数は…に更新」 uses it, falling back to the latest
  change (`latestCapturedAt`) for rows written before #393. A talent whose videos were
  measured but who has fewer than two points still gets a row, with this date and no gain.

The music rising boards (`music_rankings`, 7 and 30 days) pass the same three inputs
(#411): each version's publish time (`streams.started_at`), the sweep days, and one
board-wide `measuredAt` (the latest `video_stats.fetched_at` over the music slice). So every
song's windows end on the same last sweep day, the board's "today": a song the sweep stopped
reading gains 0 there rather than showing the weeks it was last read. Their history read
keeps every row of the 35-day scan (no per-video cap, which could drop the reading that
opens a window), plus each music video's last row with a view count from the 90 days before
it (a `LATERAL … LIMIT 1` range scan of the PK index), so a video whose count did not change
for a while starts from a real total. Both ranges count back from that `measuredAt`, not
from the job's clock, so a sweep that has been off for days does not move the scan past
the opening of the 30-day window; and no row after it is read, so a sweep running while
the job reads cannot give some songs a later day than others (its day is also added to the
sweep days, so every song's windows end on it). Before #411, a version first seen inside
the scan added its whole count to the song's gain on that day.

The sweep days here are not per talent: the days a complete run finished on (and, before
the run log starts, the days with any `channel_stats_history` row). From the log's first
day the boards also pass `sweepDaysOnlyFrom` (#412): a day with only a stopped run is no
point for any song, whether or not its versions have rows that day, and the day of
`measuredAt` is added only when a complete run finished on it, so with a stopped last run
every song's windows end on the last complete run's day. A version published inside a
window counts every view it has when the song has an older version (whose readings give
the series a day before it went up); a song's only version has no such day, so its gain
runs from its first reading, not from zero.

Known limits, not fixed by #393:

- **Before the run log starts** (runs from before #412), a sweep that stopped partway still
  looks like a full one, and a day is a sweep day for every talent. This ages out of the
  120 days.
- **A talent with some videos unread** by a run is measured only when every batch holding
  their videos was answered; a video that the API leaves out (private, removed) does not
  count against them, so one of several videos made private for a week is still carried
  as unchanged.
- **A day with a complete run and a later partial one** is a measured day, and its point
  takes each video's latest reading of the day, some from the partial run. The readings
  are real; the rest of that run's gain shows on the next day.
- **The music boards and the song gains** use the days with a complete run, not per talent,
  so a complete run with a few failed batches still counts there.
- **A video published on a day the sweep did not run** has no point on its publish day, so
  its first count lands on the next measured day, which can be in the next week.
- **How the per-talent read stays bounded** (#415): three range scans of the
  `(video_id, captured_at)` PK per video — the newest 200 rows (`LIMIT`), the rows of the
  last 120 days, and the last row before them — instead of two window functions over every
  row of the talent's videos. A video's older rows are never read.
- **Before the last 120 days** only the 200-row cap applies. If the sweep has not run for
  more than about 30 days, the 90-day window reaches back past that and a busy video's
  oldest in-window readings can again be cut.

Still reading the whole table, deliberately: `/tags/{tag}`, at request time. That is its own
problem, not this one. `/talents?view=collab` (the orbit graph) reads the nightly snapshot
(#490), and the whole table only when no snapshot row fits the current roster.
`/branches/{branch}` reads one sum per host instead (`getHostTotals`, #651).

### 4.6 Build-time guarantee

None of the levers add prerendered paths, so **Vercel build time is unaffected**
(since #284 the talent routes prerender one sample talent per locale, not the roster) — the expensive thing (fanning out ~150 param prerenders) is
still avoided. We move cost from build → first request, and make that first request small
and cached.

### 4.7 Verification plan for the implementation issue

- `NEXT_PRIVATE_DEBUG_CACHE=1 npm run start` to confirm cache hits/misses and that the
  scoped read is what runs on a cold request.
- Compare cold-request payload size and DB rows read before/after (whole table vs one
  talent).
- Confirm `npm run build` time is unchanged (no new prerenders).
- Confirm a single ingested stream invalidates only the affected talent tag(s).
- The `verify` CI workflow (`.github/workflows/ci.yml`) stays green (lint, typecheck,
  unit, stories, build, e2e).

---

## 5. Storybook hosting + Basic Auth

> **Status.** The Basic Auth gate has shipped (`src/proxy.ts`,
> `src/security/storybook-auth.ts`), and `public/storybook` is in `.gitignore`. Nothing in
> this repo builds Storybook into that folder on deploy. The Vercel project may have its
> own Build Command; that hasn't been checked.

**Goal (operator):** host the static Storybook on the production domain, but gate it
behind **Basic Authentication via Next.js middleware** so it is not fully public.

### 5.1 The Next.js 16 reality that shapes this

> ⚠️ **Middleware is renamed to "Proxy" in Next.js 16** and there can be **only one
> proxy file per project** (`node_modules/next/dist/docs/.../proxy.md`). This repo
> **already has** [`src/proxy.ts`](../src/proxy.ts) doing locale routing. Therefore the
> Basic Auth gate must be **composed into the existing `src/proxy.ts`** — you cannot add
> a separate `middleware.ts`/`proxy.ts`.

Two more facts that make this clean:

- **Proxy defaults to the Node.js runtime** in Next 16 (no longer Edge-only). So we can
  reuse the existing constant-time compare pattern from
  [`src/ingestion/auth.ts`](../src/ingestion/auth.ts) (`node:crypto` `timingSafeEqual`).
  The `runtime` config option is **not** available in proxy and will throw if set.
- **Without a `matcher`, proxy runs on every request including `public/` assets.** The
  current matcher excludes `api`, `_next/static`, `_next/image`, and metadata files —
  but **not** `public/`. So files served from `public/storybook/**` *are* matched, which
  means a Basic Auth gate there genuinely protects **all** Storybook assets (it cannot be
  bypassed by deep-linking an asset URL). ✅

### 5.2 Recommended approach — serve static Storybook from `public/storybook`, gate in proxy

1. **Build Storybook at deploy time** into the app's `public/` dir, not committed to git:
   - `npm run build-storybook -- -o public/storybook` (Storybook outputs `storybook-static` by default; redirect it under `public/`).
   - Wire it into the Vercel build (e.g. a `prebuild` script or the project's Build
     Command) so `public/storybook/` is regenerated each deploy.
   - Add `public/storybook` to `.gitignore` so the build artifact never lands in the repo.
   - **Caveat:** Storybook must resolve its assets under the `/storybook` sub-path. Verify
     the built `index.html` references work under the sub-path (set Storybook's base/href
     if needed). Confirm in a preview deploy before shipping.
2. **Compose Basic Auth into `src/proxy.ts`** — pseudocode (verify against `proxy.md` and
   `src/ingestion/auth.ts` before implementing):

   ```ts
   // src/proxy.ts (Node.js runtime)
   export function proxy(request: NextRequest) {
     const { pathname } = request.nextUrl;

     // 1. Storybook gate — handle BEFORE locale logic, and do NOT locale-redirect it.
     if (pathname === '/storybook' || pathname.startsWith('/storybook/')) {
       if (!isStorybookAuthorized(request)) {
         return new NextResponse('Authentication required', {
           status: 401,
           headers: { 'WWW-Authenticate': 'Basic realm="HoloSphere Storybook"' },
         });
       }
       return; // authorized → let the static file through
     }

     // 2. existing locale-routing logic … (unchanged)
   }
   ```

   - `isStorybookAuthorized` parses the `Authorization: Basic <base64>` header, splits
     `user:pass`, and constant-time-compares against `STORYBOOK_BASIC_AUTH_USER` /
     `STORYBOOK_BASIC_AUTH_PASSWORD` env vars. **Fail closed** when unset (mirror
     `isIngestAuthorized`).
3. **Extend the matcher** so `/storybook/:path*` is covered (the current negative-lookahead
   pattern already matches it, since only `api`/`_next/*`/metadata are excluded — confirm
   with the experimental `unstable_doesProxyMatch` test util).

### 5.3 Environment variables

| Variable | Where | Purpose |
| --- | --- | --- |
| `STORYBOOK_BASIC_AUTH_USER` | Vercel env | Basic Auth username for `/storybook` |
| `STORYBOOK_BASIC_AUTH_PASSWORD` | Vercel env (secret) | Basic Auth password for `/storybook` |

### 5.4 Security notes

- Basic Auth is a **soft gate** (shared credential, base64 — not encryption). It is
  acceptable for an internal design system **only over HTTPS** (Vercel is HTTPS-only).
- It is **not** an identity system; do not reuse these credentials for anything sensitive.
- Keep the gate logic ordered **before** locale redirect so Storybook URLs are never
  rewritten to `/{locale}/storybook`.

### 5.5 Alternatives considered

- **Separate Storybook deployment (Chromatic / standalone Vercel project).** Cleaner build
  isolation, but it is *not on the production domain* and would need its own auth — rejected
  per the operator's requirement.
- **`next.config` `rewrites` to an external Storybook host.** More moving parts; the
  `public/storybook` + proxy approach keeps it on-domain with one auth gate.

---

## 6. Scheduled jobs for DB metric updates

> **Status.** Option B has shipped (`refresh-metrics.yml`,
> `src/scripts/refresh-metrics.ts`). It also records channel totals, and visits the videos
> that have gone longest without an update first. Growth over time is in separate tables,
> `video_stats_history` and `channel_stats_history`, which get a row the first time a
> video or channel is read, then only when a count changes; `video_stats` still holds the latest counts. Each run reads every
> video in `streams` (no filter) in batches of 50, at 1 unit per batch, plus 1 unit per
> 50 registered channels. Every run measured from 2026-11-29 to 2026-12-02 used **1,939
> units**: 1,937 for 96,830 videos (96,830 ÷ 50, rounded up) and 2 for the channels. Its
> two runs a day use about **3,878** of the 10,000. The cost grows with the number of
> videos, so the 10k-video example below is out of date. The job has no revalidate hook, and no liveness check on GitHub.
>
> **Where it runs (#322).** Metrics and analytics run on AWS (EventBridge Scheduler → one
> CodeBuild project per job): metrics since 2026-12-02 01:23 JST and analytics since
> 13:24 JST that day; incremental ingest since 2026-12-04 (every 2 hours). All five GitHub
> workflows are disabled, and catch-up's and normalize tags' AWS schedules are off. Its two stacks were created on 2026-12-01 (#322 has the current
> state). AWS takes over one job at a time. Metrics and analytics are approved for it, and so is
> incremental ingest once the fixes for #308 and #323 are live and the Gemini model change
> (#349) is done. Its schedule also waits for the fixes for #325 and #355. Once `main` has
> #355's script, test runs also wait until the site with #355 is live. Catch-up and normalize
> tags are not. To move a job, its GitHub workflow is turned off first. Once GitHub has
> no unfinished run, the job is tested once on AWS, and then its AWS schedule is turned
> on, so the two never run together. The workflow files stay as a fallback. The `MAX_*` limits GitHub has and the quota
> rules stay the same. Incremental ingest has its own script on AWS, which is stricter
> about malformed responses, an empty channel list, `youtubeFailed`, lost responses,
> RSS feeds that can't be read or have no videos, failed answer checks, and runs where 2
> or more videos fail in Gemini and none is saved or `invalid` (#355). AWS adds an alert for jobs that run at least daily but don't
> succeed in time. See [`AWS_SCHEDULED_JOBS.md`](./AWS_SCHEDULED_JOBS.md). §6.1–§6.5 are
> the June design, which used only GitHub Actions.

**Goal (operator):** never fetch YouTube metrics dynamically on page load. A periodic
**GitHub Actions or AWS** job (not Vercel Cron) fetches metrics and **UPSERTs** them to Neon.
Video IDs are already in the DB (`streams.id`), so we **batch `videos.list` (≤50 IDs/call)**
and never touch the expensive `search.list`. Exact endpoint/quota rules live in
[`docs/YOUTUBE_API_RULES.md`](./YOUTUBE_API_RULES.md); this section is the *architecture*.

### 6.1 Why GitHub Actions, not Vercel Cron

Same constraint as ingestion: the project is on **Vercel Hobby**, where Vercel Cron runs
**at most once per day**. GitHub Actions already drives ingestion
(`incremental-ingest.yml`, `catchup-sweep.yml`) and is the established scheduler. Metrics
refresh follows the same pattern. See
[`docs/incremental-ingestion-design.md`](./incremental-ingestion-design.md).

### 6.2 Data model (new) — `video_stats`

Store metrics in a **separate** table keyed by video id, **not** as new columns on
`streams`. This keeps the dashboard's hot `getStreams()` read lean (it already trims
columns it doesn't need) and lets metrics refresh on their own cadence.

```sql
-- v1: latest snapshot (UPSERT on video_id)
CREATE TABLE video_stats (
  video_id      text PRIMARY KEY REFERENCES streams(id) ON DELETE CASCADE,
  view_count    bigint,
  like_count    bigint,
  comment_count bigint,
  fetched_at    timestamptz NOT NULL DEFAULT now()
);
```

> **Future extension (analytics dashboard):** to chart *growth over time*, switch to a
> time-series shape — composite PK `(video_id, captured_at)`, append-only — which the
> [UX strategy](./UX_STRATEGY.md) dashboard personas will want. Start with the snapshot
> table; the migration to time-series is additive.

Implement via a new Drizzle migration (`npm run db:generate` → `db:migrate`). Some
YouTube counts (e.g. `likeCount`) can be hidden/absent — columns are **nullable**.

### 6.3 Refresh job — two implementation options

| | **Option A — endpoint-driven** | **Option B — script-driven (recommended)** |
| --- | --- | --- |
| Shape | New `POST /api/metrics/refresh` on Vercel; workflow calls it, paginating batches | New `src/scripts/refresh-metrics.ts`; workflow runs it with `tsx` |
| Mirrors | `incremental-ingest.yml` → poll endpoint | `catchup-sweep.yml` → `seed-historical.ts` |
| Time limit | Bound by serverless function limits → must page in small chunks | Runs in the Actions runner (Node) → no serverless time limit; can sweep all videos in one run |
| Auth | `INGEST_API_KEY` bearer | `PROD_POSTGRES_URL` + `YOUTUBE_API_KEY` as job secrets |
| Best for | On-demand / incremental refresh of recent videos | Periodic **full** metrics sweep |

**Recommendation:** Option B for the scheduled sweep (simplest, no time-limit gymnastics,
consistent with `catchup-sweep.yml`). Option A can be added later if on-demand refresh of
just-ingested videos is wanted.

### 6.4 Job flow (Option B)

```
.github/workflows/refresh-metrics.yml   (schedule: "0 */12 * * *" — every 12h; ~5 min bounded-concurrency sweep)
  └─ job: refresh
       1. checkout + setup Node + npm ci
       2. npx tsx src/scripts/refresh-metrics.ts
            a. SELECT id FROM streams            (all video IDs — already in DB)
            b. chunk IDs into batches of ≤ 50
            c. for each batch: videos.list?part=statistics&id=<≤50 ids>   (1 quota unit/call)
            d. UPSERT into video_stats (view/like/comment + fetched_at)   (idempotent)
       3. (optional) POST a revalidate hook or rely on cacheLife window
     env:
       YOUTUBE_API_KEY      (secret)
       PROD_POSTGRES_URL    (secret, exported as POSTGRES_URL for the script)
```

Design properties (mirroring the ingestion workflows):

- **Idempotent** — UPSERT keyed on `video_id`; safe to re-run / overlap.
- **Batched** — `videos.list` is **1 quota unit per call regardless of how many IDs
  (≤50)**, so N videos cost `ceil(N/50)` units. Even 10k videos ≈ 200 units vs the 10,000
  units/day default quota — trivial, even multiple times per day.
- **No `search.list`** — that costs **100 units/call** and is **banned** for this use; we
  already have the IDs.
- **Concurrency guard + liveness** — reuse the `concurrency:` and liveness-check patterns
  from the existing workflows so overlapping runs and a silently-stopped scheduler are
  caught.
- **Cache coherence** — metrics land in `video_stats`; the dashboard reads pick them up on
  the next `cacheLife('hours')` revalidation, or add a `revalidateTag` hook for immediacy.

### 6.5 Secrets

| Secret | Used by | Purpose |
| --- | --- | --- |
| `YOUTUBE_API_KEY` | refresh job | `videos.list` calls |
| `PROD_POSTGRES_URL` | refresh job | Direct UPSERT into Neon (exported as `POSTGRES_URL`) |
| `INGEST_API_KEY` | (Option A only) | Bearer auth for `POST /api/metrics/refresh` |

---

## Appendix — quick reference for AI agents

- **Do not** list the roster in the talent routes' `generateStaticParams` — it reintroduces the build blow-up. They return one sample (`sample-params.ts`), which they need to give an unknown id a real 404 (#284).
- **Do not** call `notFound()` only under `<Suspense>` or a `loading.tsx` — the status is already 200 by then. Check the id before the boundary (#284).
- **Do not** reintroduce `unstable_cache` — use `use cache` + `cacheLife` (Cache Components is on).
- **Do not** create a second middleware/proxy file — compose into `src/proxy.ts` (single-file rule).
- **Do not** fetch YouTube data on page render — see [`docs/YOUTUBE_API_RULES.md`](./YOUTUBE_API_RULES.md).
- **Do** scope per-talent reads and cache the *derived* (small) result.
- **Do** read `node_modules/next/dist/docs/` for the exact Next.js 16 API before coding (per `AGENTS.md`).

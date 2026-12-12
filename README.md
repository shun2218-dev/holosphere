# HoloSphere

A searchable guide to Hololive (VTuber) songs and fandom data. It has song and
talent pages, and a collab view: one talent in the middle of the people they
stream with most, the whole network as an **orbital map**, collabs across branches
and the share of collabs each year.

Built with Next.js 16 (App Router + Cache Components), React 19, Tailwind CSS v4,
Vercel Postgres + Drizzle ORM, and TypeScript.

> **New to the visualizations?** See [`docs/visualizations.md`](docs/visualizations.md)
> for a developer spec of the collaboration graph and the collab view's map.
>
> **New to the UI structure?** See [`docs/OOUI_MODEL.md`](docs/OOUI_MODEL.md) — the
> objects the product is made of, the views each one gets, and how they link together.

## Architecture

The guiding rule is a hard split between **domain logic** and **presentation**:

| Layer | Location | Responsibility | Tested by |
| --- | --- | --- | --- |
| Domain | `src/domain/` | Pure, framework-free aggregation & geometry (no React, no DOM) | Vitest (`unit`, jsdom) |
| Data (fixture) | `src/data/` | Canonical sample dataset — seeds the DB, feeds tests & Storybook | — |
| Persistence | `src/db/` | Drizzle schema + cached (`use cache`) reads mapping Postgres rows → domain models; Server Action mutations | Vitest (mocked DB) |
| Components | `src/components/` | Thin, accessible SVG/DOM rendering over domain output | Vitest RTL + Storybook play tests |
| Page | `src/app/` | Server-composed dashboard (async RSC fetching from Postgres) | Playwright E2E |

`src/domain/` is grouped by the **object** each builder describes —
`talent/`, `song/`, `video/`, `branch/`, `tag/` — with the modules that
describe a *relationship, a time series or geometry* rather than an object
staying at the root. See [`docs/OOUI_MODEL.md`](docs/OOUI_MODEL.md) §7.

Key domain modules:

- `graph.ts` — `buildCollaborationGraph(talents, streams)` → undirected weighted graph.
- `layout.ts` — `computeOrbitalLayout(graph)` → deterministic concentric-ring positions.
- `collab/ego-map.ts` — `buildEgoMap` → one talent's partners placed round them (#418).
- `collab/collab-share.ts` — `buildCollabShare` → each year's share of collab streams.
- `heatmap.ts` — `buildActivityHeatmap` → weekday × hour-of-day grid (JST).
- `branch/branch-matrix.ts` — `buildBranchCollabMatrix` → cross-branch collaboration matrix.
- `talent/leaderboard.ts` — `buildAirtimeLeaderboard` → talents ranked by hosted airtime.
- `talent/calendar.ts` — `buildCelebrationCalendar` → upcoming birthdays / debut anniversaries.
- `talent/talent-theme.ts` — `talentTheme` → a talent's page colours, with readable contrast.
- `talent/direction.ts` — `buildDirection` → each kind's yearly share of a talent's own videos.
- `talent/music-highlights.ts` — `buildMusicHighlights` → the songs and pictures on their page.

The site is organised around its **objects** — Talent, Song, Video, Branch, Tag
— rather than around tasks or visualizations; [`docs/OOUI_MODEL.md`](docs/OOUI_MODEL.md)
is the canon (objects, view matrix, navigation graph, vocabulary). The rule is
that every object you can see can be opened (§4 there lists known gaps), and
every object has one canonical URL. Home (`/`) is search first: a field that submits to the catalog, the groups with their
counts, the songs the most talents have sung or danced, and the songs gaining
views. It only reads cached queries, so it still prerenders.

**Talents**

- `/talents` — the roster **directory**: a picture of each talent, grouped by
  branch, with a name search and branch links. People who graduated or ended their
  activities are in one last section. The pictures and that section come from
  reviewed lists (`docs/UI_SPEC.md` §1.2). Like the music catalog the URL is the
  single source of truth (`?q=` `?branch=`), so a filtered list can be shared.
  Inside each section, ordering is editorial (branch → generation → debut → roster
  file) and carries no metric.
- `/talents?view=collab` — collabs, centred on one person (#418). Pick a talent
  (`?talent=`) to see the people they streamed with most, closest first, with a
  list beside the map. With no one picked, the whole-roster graph shows, filtered
  by branch. Below it are the cross-branch matrix by Japan-time year (a nightly
  snapshot) and each year's share of collab streams. Ranks appear only once a
  talent is picked; with no one picked there is no ranking across talents.
- `/talents?view=activity` — what is happening across hololive, as one column
  to read (#419): this week's celebrations, rising and resurfacing videos, videos
  near a milestone, the overall daily growth in views, when streams start, and
  everyone's airtime (closed until opened). The celebrations come from the roster;
  every other section reads a **precomputed nightly rollup**. Since v1.19.0 this view
  never reads the raw `streams` table.
- `/talents/[talentId]` — one talent's page, in their own colours: their artwork
  and next celebration, a sticky table of contents and (on wide screens) a summary
  column, then their most viewed songs and recent originals, views gained week by
  week, the videos that took off, recent videos, how their mix of videos has changed
  over their own years, games and topics, and the talents they stream with. A
  talent with no videos yet gets a short page that says so.
- `/talents/[talentId]/with/[partnerId]` — the streams two talents were both in:
  the count (the same as the talent page's collaborators), streams per year and the
  list, filterable by whose channel it was, over a gradient of both talents' colours.
  The person whose page you came from comes first; the canonical URL sorts the ids.
- `/talents/[talentId]/music` — that talent's songs: one count, 歌のあゆみ, and
  the list in tabs (歌 / 踊ってみた / Shorts / 歌枠). Sorting by views compares a
  talent only with their own songs (the no-shaming rule).

**Branches and tags**

- `/branches/[branch]` — one branch: its members (roster order, no per-talent
  metric) and how much the branch has streamed. There is deliberately no branch
  *collection* view — there are only three.
- `/tags` — the tag overview: the tags with the highest response rates, each
  linked to its page, and how the mix of streams has changed.
- `/tags/[tag]` — one tag: the streams carrying it, newest first, and the
  talents who stream it (roster order — a tag page is not a leaderboard).

A presentation is never its own route: `?view=` selects one, and the default
serializes to the bare collection URL. `/analytics`, `/orbit` and
`/music/talents/[id]` were routes before v1.18.0 and now **308-redirect** to
their object-oriented addresses (the last one carrying its query string).

Only `/talents?view=collab`, `/tags/[tag]` and `/branches/[branch]` read every
stream (`getStreams()`, hourly `use cache`). Branch pages are prerendered and
refreshed hourly. The other two run per request, and on Vercel cache entries usually
don't persist between requests, so they can read the whole table again (see
[`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) §3.2). The talent page uses
per-talent reads plus the cached roster.

The **Music pages** (`/music`) cover songs and their videos. They only read the
database, so they use **no YouTube API quota**:

- `getMusicCatalog()` is one cached read of every music video. Home, `/music`, the
  song pages and talents' music pages search, filter and group it in memory
  (`src/domain/{video,song}/`).
- `/music/songs` and the "All songs" count on Home read the nightly `music_songs`
  table, so new videos wait for the next run and the numbers can differ from the
  song pages. Only rows stored under an alternate spelling are replaced from the
  catalog. The "Passed down" board on `/music` is built from the catalog.
- `src/domain/song/song-tags.ts` decides which song a tag names. Pages and the
  nightly job pass it the list of alternate spellings (`canonicalTagForSongKey`).
- The rising-song boards on Home and `/music` read the nightly `music_rankings`
  snapshot. `/music` skips both of its boards during a search.
- The songs on a talent's own page come from a per-talent read, `getTalentMusic()`.

The pages:

- `/music` — searchable, facetable catalog (type / solo·collab / branch / Shorts
  / karaoke). A search shows matching songs and talents above the videos. The URL
  is the single source of truth, so search and filters need no client JS (a GET
  form + `<Link>` chips) and every view is shareable.
- `/music/songs` — the **Song** collection, with the most videos first. That
  ranks a *work*, not a person; no singer is named or ordered there (the song
  page lists its videos in posting order).
- `/music/songs/[songKey]` — **every video** of one song, grouped by its
  song-name tag and shown in posting order (a "by views" order is opt-in, never
  a ranking), filterable by kind. Shorts and karaoke are included; older
  `?shorts=` / `?karaoke=` links keep their meaning. A **dance cover** (踊ってみた) belongs to the song too and appears
  here with its own label — the `/music` list leaves it out, because that list
  is about songs *as sung*.

A talent's own discography lives with the talent, at
`/talents/[talentId]/music`.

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

`npm install` / `npm ci` (and `npm run build`, via `prebuild`) run
`scripts/patch-next-chunk-size.mjs`, which raises React Fizz's default
`progressiveChunkSize` inside Next's app-page runtimes to 1 MiB. Without it, a
prerendered shell over 12,800 bytes makes the PPR resume reuse `S:n` ids, so content
shows up twice or stays hidden without JavaScript (#459). The script fails the install
if the pattern isn't found exactly once per file, e.g. after a Next upgrade: then
re-check the bug against the new Next before updating the script.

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
npm run db:seed          # load the fixture (78 talents / 15 streams)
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

### Updating talents in the database

**The site shows the names and colours in its database, not the ones in
`src/data/hololive.ts`.** Changing a name or colour in that file and releasing it
doesn't change the one in production. Only two things come from the file and change
with the release, without any database change: the order of people who debuted on the
same day, and the name tags that `/tags` leaves out. For names, colours and new
talents, after the change is merged, use
[`sync-roster.ts`](src/scripts/sync-roster.ts) from a checkout that has the change.
It only reads unless you add `--apply`, and never deletes talents. For production,
get the owner's approval before the first step, and again before `--apply`:

```bash
# 1. Show every difference. --remote is needed for any database that isn't local.
npx tsx src/scripts/sync-roster.ts --env .env.production --remote
# 2. Choose what to write. This shows the changes, a plan ID and the undo SQL.
npx tsx src/scripts/sync-roster.ts --env .env.production --remote --columns color
# 3. Check and save that output, then write exactly that plan.
npx tsx src/scripts/sync-roster.ts --env .env.production --remote --columns color \
  --apply --plan <id>
```

`--columns` accepts `color`, `name` and `name_jp`, and `--insert <id>,<id>` adds new
talents. If the target or anything that would be written has changed since step 2,
nothing is written. To undo it, run the saved SQL on the same database. Each block
changes everything or nothing, and stops if any of its rows has changed. The block for
new talents also stops if any row in another table points at them, because deleting a
talent would delete those rows too (`ON DELETE CASCADE`). It can only check foreign
keys to exactly `talents.id`, so it stops if there's any other kind. It also stops,
without deleting anything, if it waits over 10 seconds for a lock, for example during a
migration. You can run it again later. `--help` has all the steps.

The URL must name its database, and its user name and password must be URL-encoded.
**Put it in quotes in the env file**: without them, a space and then `#` starts a
comment, so the rest of the URL is lost. All the scripts that read a database URL with
`urlFromEnvFile` stop if a `#` without a space before it cut the URL. `sync-roster.ts`
also stops before it connects or shows any of the URL, if pg could misread the URL it
gets. It doesn't support sockets.

**When the site shows it.** The script can't refresh the site's caches, and neither
can the undo SQL, so an undo takes just as long to show as a change. The routes
don't refresh `TALENTS_TAG`, which the roster read uses: `/api/revalidate-analytics`
only refreshes `ANALYTICS_TAG`, and the ingestion routes only `STREAMS_TAG`. **Don't
run ingestion to refresh colours.** Without a new deployment:

- Cached data (`cacheLife('hours')`) is refreshed in the background by the first
  visit after an hour, and that visit still gets the old data. Without visits, it
  expires after a day, and the next visit waits for the new data.
- Each server instance and each prerendered page has its own cache, so old and new
  colours can appear together for a while. Expect an hour or two on busy pages.
  There's no exact limit: a quiet page can show the old colours for a day or more, and
  an open tab until it's reloaded.

A new deployment with a new build starts with empty server caches, so it shows the
change straight away. For colours and names, it's safe to update the database before or
after the release: the site shows the database's, and the old and new code work with
the old or new ones. **If you're also releasing, update them just before merging the
release PR**, so the new build reads the new ones. The old site may show them before then. If you
update them after the release, wait, or redeploy with a new build. The same goes for
new talents, unless their generation is new.

**New talents in a new generation: add them only after the release.** If any talent in
the database has a generation that the code doesn't know, its pages show the error
page as soon as they need to read the roster again, for everyone and not only the new
talents. Most still answer 200, so check what the page shows, not only its status.
A build of that code fails too. The order is:

1. Apply the migration that adds the generation, before merging the release PR. The
   old code works with it, as long as no talent uses it. Update colours and names now
   too, without `--insert`.
2. Merge. When the new version is live, check it. It works without the new talents.
   Wait until no pages or builds use the old code with this database: check for traffic
   to its deployment (its own URL still works), and for builds of other branches.
3. Run the dry run and `--insert` for the new talents, and save the undo SQL.
   `copy-local-to-prod.ts` would add them too, so **don't run it before this step**.
   From now on, a build of any branch without the new generation fails if it uses this
   database. Merge this change into an old branch before you push it.
4. To show them straight away, redeploy the **new** version with a new build.
   Otherwise, wait. A new talent's page that was opened too early can stay "not found"
   for as long as the old data does.

**To roll back to a version that doesn't know the generation, run the undo SQL for the
new talents first**, check that they're gone, then roll back. Do this even if pages
still work, because the old version's caches can hide the problem for a while. If any
row points at them, such as their videos, the undo stops. Then don't roll back to that
version: fix the problem in a new release. Leave the generation in the
enum, which is harmless. Postgres can't remove just one value.

**Update your local database too** (`--env .env.local`, with the same choices).
For talents already in production, `copy-local-to-prod.ts` overwrites every column
except `id` and `name_jp`. It adds missing talents with every column, including
`name_jp`. So an old local database would put the old colours back in production, and
a `name_jp` fix for a talent already there needs `sync-roster.ts`.
`copy-prod-to-local.ts` replaces your local colours with production's, so don't use it
between the two updates.

**If you undo it in production, undo it locally too before you use
`copy-local-to-prod.ts`.** Otherwise, the copy puts the undone colours and names back
(but not `name_jp` for talents already there), and adds the undone new talents again.
Use the undo SQL saved from the **local** run. Don't run production's there, because
the old values can be different. If you don't have the local SQL, or it stops, **don't
copy**.

[`vercel.json`](vercel.json) runs the functions in Singapore (`sin1`), in the same
region as the production database. If the database moves, change this too. The Hobby
plan allows only one region.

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

## Scheduled jobs: GitHub Actions and AWS

**Metrics and analytics run on AWS** (EventBridge Scheduler → CodeBuild): metrics
since 2026-12-02 01:23 JST, and analytics since 13:24 JST the same day. Their GitHub
workflows (`refresh-metrics.yml`, `refresh-analytics.yml`) are disabled. **Incremental
ingest runs on AWS** every 2 hours since 2026-12-04 (approved by the owner); its GitHub
workflow stays disabled. Catch-up and normalize tags are disabled on GitHub Actions, and
their AWS schedules are off. AWS takes over one job at a time. Its two stacks were created on
2026-12-01 (#322 has the current state). **Metrics and analytics** are approved.
**Incremental ingest** is approved too, but only on AWS, and only once the fixes for
#308 and #323 are live and the Gemini model change (#349) is done. Its schedule must also stay off until the fixes for #325 and #355 are live.
Once `main` has #355's script, test runs must also wait until the site with #355 is live.
Catch-up and normalize tags aren't approved. To move a job, turn
its GitHub workflow off, wait until GitHub has no unfinished run, test it once on AWS,
and then turn its AWS schedule on. Never leave both on. The workflow files stay as a fallback. Follow
[`docs/AWS_SCHEDULED_JOBS.md`](docs/AWS_SCHEDULED_JOBS.md) to set it up, move a job
or go back. Turning ingestion on won't fill every gap, as that guide explains.

## Incremental ingestion in production

This section describes the GitHub Actions setup. When its schedule is on, new
finished streams are picked up automatically by a **GitHub Actions scheduler**
([`incremental-ingest.yml`](.github/workflows/incremental-ingest.yml),
every 2 hours): it GETs `/api/ingestion/channels` and then POSTs
`/api/ingestion/poll` for each of the ~77 rostered channels, **sequentially**
(parallel polls would stampede the Vercel Hobby function limits and the Postgres
connection pool). All real work — RSS dedup → hydrate → Gemini extract →
validate → upsert → cache revalidation — happens server-side in the poll
endpoint; the workflow is a thin trigger that mirrors the dev-only n8n blueprint
(`n8n/incremental-poll.workflow.json`). Unlike the workflow, the blueprint's POST node
has no setting to continue after an error, so one failed poll, such as a 502 for an
invalid feed, may stop the remaining channels. Vercel Cron is not used because the Hobby
plan caps it at once per day. The AWS version of this job is
[`scripts/jobs/incremental-ingest.sh`](scripts/jobs/incremental-ingest.sh). Until
the workflow is removed, make any change to the limits or messages they share in
both. The AWS version also has stricter checks that the workflow doesn't, including
the two for Gemini's answers (#355). The start of the script lists them.

> Scheduled workflows only fire from the repository's **default branch** — the
> workflow files must land there before the cron starts ticking.

### Required secrets / variables (GitHub → Settings → Secrets and variables → Actions)

These are for the GitHub workflows. AWS keeps its secrets in SSM Parameter Store
([how to enter them](docs/AWS_SCHEDULED_JOBS.md#5-enter-the-secrets)).

| Name | Used by | Value |
| --- | --- | --- |
| `INGEST_API_KEY` (secret) | incremental-ingest; refresh-analytics (optional) | The Bearer token the ingestion endpoints expect (same value as the Vercel env). |
| `APP_URL` (secret or variable) | incremental-ingest; refresh-analytics (optional) | Deployment origin, e.g. `https://holosphere.example.com` — no trailing slash needed. |
| `YOUTUBE_API_KEY` (secret) | catchup-sweep, refresh-metrics | YouTube Data API key. |
| `GEMINI_API_KEY` (secret) | catchup-sweep | Gemini API key for the backfill CLI. |
| `PROD_POSTGRES_URL` (secret) | catchup-sweep, refresh-metrics, refresh-analytics, normalize-tags | Production Postgres connection string (the scripts write over TCP). |

### Catch-up sweep (RSS window)

The poll endpoint only sees each channel's latest ~15 RSS items, so an upload
burst or a long-pending premiere can age out of the window before it finishes.
[`catchup-sweep.yml`](.github/workflows/catchup-sweep.yml) is meant to reconcile such
gaps **weekly** (it is **disabled** on GitHub and AWS and not approved to run; see
above) by re-running the existing backfill CLI over every channel's full
history (`seed-historical.ts --all`, no `--force`): the dedup gate skips every
already-ingested row (no Gemini cost) and only true gaps are re-attempted.

### Quarantine (doomed videos) & manual override

Gemini occasionally safety-blocks an extraction; the block is content-level and
**non-deterministic**, so the extractor first walks a retry ladder (description
stripped, then plain re-attempts). Each time a try ends in a blocked, empty or
unusable answer (cut off, or with the wrong JSON or shape), the poll adds 1 to the
video's `attempts` in `ingestion_failures` (one row per video). **After 5 recorded
failures, the video is quarantined**: `/api/ingestion/poll` skips it
(`skippedQuarantined` in the summary). A later success clears the marker.
Transport and quota errors don't count.

**A format change could make every answer unusable, so failed videos aren't retried
without a check** ([#355](https://github.com/shun2218-dev/holosphere/issues/355)).
A video's first try needs no check. Before retrying a video with a marker, and after a
blocked, empty or unusable answer, the poll sends Gemini a fixed, invented video. The
new failure is saved before the check. If it can't be saved, or the check fails for any
reason, the request stops and leaves the rest for a later poll (`deferred`). There is at
most one check for each channel request, and its result is reused. Videos without
markers go first. `answerCheck` in the response is `not-needed`, `ok` or
`failed`.

**This doesn't limit everything.** Checks cost extra, with no total limit during an
outage. Some failures don't count toward the 5 tries and have no try limit, including
4xx errors from Gemini other than 422, and errors in our own code. Partial outages can
still quarantine good videos, and waiting videos can drop out of the RSS feed. The
[AWS guide](docs/AWS_SCHEDULED_JOBS.md#unusable-answers-and-the-answer-check-355) has
the exact limits and the rollout steps.

To force in a video that keeps failing (deterministic YouTube fields, host-only
participants, operator tags — no Gemini), clearing its quarantine row, use the script
below. **It saves the host as the only participant, so a collab loses its other
participants.** Don't use it to recover good videos after an outage:

```bash
npx tsx src/scripts/ingest-video-override.ts --video <videoId> --host <talentId> \
  --tags game,Minecraft            # ENV_FILE=.env.production to target prod
```

### Observability

- Each scheduler run prints a per-channel summary line and writes the
  **aggregate** (ingested / skippedQuarantined / geminiFailed / quotaExhausted /
  invalid / dbFailed) to the run's step summary. The poll response also has
  `youtubeFailed`: the new videos whose details YouTube's `videos.list` failed to
  return, or that weren't returned before the site stopped waiting (after about 30
  seconds). Only the AWS version of the job checks
  it, and it fails if the count is 1 or more, is missing, or is unknown because a
  poll response was lost (a timeout, a crash, or a gateway error, which doesn't have
  the route's own marker). It also fails if any channel's RSS feed can't be read, or if
  no feed has any videos (`candidates`, saved videos included). It also fails if any
  answer check fails, if a response has no valid `answerCheck`, or if 2 or more videos
  failed in Gemini (`geminiFailed`) and none was saved or `invalid` in the whole run.
- The run **fails** — which triggers GitHub's scheduled-workflow failure
  notification — when aggregate thresholds are breached (see the `MAX_*` env
  block in the workflow): any quota hard-cap, any DB failure, a Gemini-failure
  spike, or ≥5 channel polls failing over HTTP.
- The weekly sweep carries a **liveness check**: it fails if the incremental
  workflow has no successful run in the last 2 hours. That is one scheduled
  interval, so a delayed run can also fail the check. It catches a
  silently-disabled schedule (GitHub disables crons after ~60 days of repo
  inactivity). It only looks at GitHub's runs, so it doesn't work for ingestion
  on AWS (#314).
- A "data last updated" surface on the dashboard (max `started_at` / last
  successful run) is possible future work; the step summaries cover the
  operational need for now.

### Verifying a full cycle end-to-end

> **Don't follow these steps now.** They use GitHub Actions, where incremental ingest
> must stay off: it's only approved on AWS, once the conditions in
> [`docs/AWS_SCHEDULED_JOBS.md`](docs/AWS_SCHEDULED_JOBS.md) are met, including #349, and also #325 and #355 for its schedule.
> Once `main` has #355's script, test runs also wait until the site with #355 is live.
> To check it there, follow that guide. Catch-up isn't approved anywhere. The steps
> stay here as a reference for how a cycle works.

1. Configure the secrets above, then trigger **Actions → Incremental ingest →
   Run workflow**. The run should poll every channel; any newly-finished VOD
   shows up as `ingested` with its id in the step summary.
2. Re-run it immediately: the aggregate must show `ingested: 0` with everything
   in `skippedExisting` — the dedup gate holds and no Gemini call is re-paid.
3. Confirm the new stream appears on the dashboard (the ingest revalidates the
   streams cache, so the next request reflects it).
4. Optionally trigger **Catch-up sweep** the same way: it should finish with
   `upserted=0` plus large `skippedExisting` counts unless a real gap existed.

## Git workflow

**Direct pushes to `main` and `develop` are prohibited** — all changes land via a
reviewed Pull Request.

> GitHub protects both branches, for admins too. Changes need a PR with a passing
> `verify` check, but no approval. Force pushes and deletion are blocked. A tracked
> `pre-push` hook also stops direct pushes before they leave your machine. After
> cloning, run:
>
> ```bash
> bash scripts/setup-hooks.sh   # sets core.hooksPath=.githooks
> ```

Flow: `feature/*`, `fix/*` or `chore/*` branch → PR into `develop` → review →
merge ([`docs/WORKFLOW_RULES.md`](docs/WORKFLOW_RULES.md)).

CI (`.github/workflows/ci.yml`) runs lint, typecheck, unit/component tests, the
migrations, seed and analytics job on a test database, Storybook story tests, the
production build, and Playwright E2E on every PR into `main` or `develop`.

### Release flow

`main` is the production branch: Vercel deploys it, scheduled workflows only
fire from it, and the AWS jobs run its latest commit. Releases go through a release branch:

1. Branch `release/vX.Y.Z` off `develop`.
2. On it: `npm version X.Y.Z --no-git-tag-version`, and move the accumulated
   **Unreleased** entries in [`CHANGELOG.md`](CHANGELOG.md) under the new
   version heading. Commit as `chore(release): vX.Y.Z`.
3. PR `release/vX.Y.Z` → `main`.
4. **If the release carries migrations** (`git diff --name-only main...release/vX.Y.Z
   -- drizzle/` is non-empty): with the release branch checked out and CI green,
   apply them to production Neon with `npm run db:migrate:prod` **before**
   merging. The merge deploys immediately, so a schema applied afterwards leaves
   a window where the new code meets the old schema.
5. Merge once CI is green. Vercel deploys production from the merge; then
   smoke-check it — load each new surface, and `curl -I` any new or retired route
   (a browser follows redirects, so it cannot tell you a 308 came back as a 200).
   Derived tables filled by a nightly job are empty until that job runs.
6. Tag the merge commit `vX.Y.Z` and publish a GitHub Release whose notes come
   from the changelog section. Publishing it runs
   `.github/workflows/close-released-issues.yml`, which closes the Issues that the
   released PRs name with a closing keyword (`Closes #n`). GitHub does not close
   them when a PR merges into `develop`, because the default branch is `main`.
   Afterwards, still check `gh issue list` for a shipped Issue left open (a PR
   without the keyword) and close it by hand.
7. After confirming production is healthy, PR the release branch back into
   `develop` so the version bump and changelog land there too.

Day to day, every PR into `develop` that changes behavior should add a line
under **Unreleased** in `CHANGELOG.md`.

## Known limitations

- **Timeline axis is ordinal, not time-proportional.** Empty intervals are
  omitted, so a multi-week gap renders as a single step. This favors showing
  observed activity densely; a proportional axis is future work.
- **Solo/collab is distinguished by color** (with a legend). A pattern/texture
  encoding would improve the colorblind experience.
- **Graph node labels** render only on hover/selection to avoid clutter, so they
  are not always visible to sighted users (the full data is in each node's
  `aria-label`).

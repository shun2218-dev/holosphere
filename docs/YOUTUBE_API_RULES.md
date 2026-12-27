# YouTube Data API — Rules for Agents

_Status: normative · Audience: every contributor, human and AI agent · Last updated: 2026-12-12_

> **These rules are mandatory.** They exist to keep HoloSphere strictly within the
> YouTube Data API v3 quota and to keep all external fetching off the request path.
> If a task seems to require breaking a rule, **stop and ask the operator** — do not
> work around it. This file is imported into agent context via
> [`CLAUDE.md`](../CLAUDE.md).

Related: [`docs/ARCHITECTURE.md`](./ARCHITECTURE.md) §6 (cron architecture),
[`docs/incremental-ingestion-design.md`](./incremental-ingestion-design.md),
existing client [`src/ingestion/youtube.ts`](../src/ingestion/youtube.ts).

---

## 1. The three hard rules

1. **NEVER fetch YouTube data during page rendering / on request.** No `videos.list`,
   `search.list`, `playlistItems.list`, or RSS read inside a Server Component, Route
   Handler that serves a page, `use cache` function, or `src/proxy.ts`. All external
   data is fetched by **background jobs** and persisted to Neon; pages read **only** the
   database (via the `use cache` layer in `src/db/queries.ts`).
2. **NEVER call `search.list`.** It costs **100 quota units** per call. We already have
   every video id in `streams.id` and every channel id in `talents.youtube_channel_id`,
   so search is never needed. Use `videos.list` / `playlistItems.list` / `channels.list`
   (1 unit each) instead.
3. **All scheduled fetching runs via GitHub Actions or the AWS jobs** (EventBridge
   Scheduler → CodeBuild, [`AWS_SCHEDULED_JOBS.md`](./AWS_SCHEDULED_JOBS.md)), never
   Vercel Cron (Hobby plan = once/day max) and never a user-triggered endpoint that fans
   out unbounded calls. GitHub Actions runs each job until that job is moved to AWS, one
   at a time. **Never leave both schedules on for the same job.** A job needs the
   operator's approval before its first AWS run, including a test. Then keep this order:
   turn its GitHub workflow off, wait until GitHub has no unfinished run, run it once on
   AWS and check it (load each page twice and judge by the second response: the first
   hit may still be the stale page, #310), then turn its AWS schedule on. Metrics and analytics are approved.
   Incremental ingest is too, but only on AWS, and only once the fixes for #308 and #323
   are live and the Gemini model change (#349) is done. That includes its test run. Its AWS schedule must also stay off until the fixes for #325
   and #355 are live. Once `main` has #355's script, its test run must also wait until
   the site with #355 is live in production. Catch-up and normalize tags aren't approved.
   As of 2026-12-04, metrics, analytics and incremental ingest run on AWS, and their
   GitHub workflows are disabled (ingest's AWS schedule was turned on 2026-12-04 with the
   owner's approval, every 2 hours). Catch-up and normalize tags are off on both GitHub
   and AWS.

---

## 2. Quota model

- **Default quota:** **10,000 units/day** per Google Cloud project (resets at midnight
  Pacific Time). Treat this as a hard ceiling; design every job to use a tiny fraction.
- **Cost is per API call, not per item.** A `videos.list` call returns up to **50** items
  for the **same 1 unit**. Always batch to 50.

| Endpoint | Quota cost / call | Items / call | Use in HoloSphere |
| --- | --- | --- | --- |
| `videos.list` | **1** | up to **50** ids | ✅ Hydrate video details + **metrics** (batch 50 ids) |
| `playlistItems.list` | **1** | up to **50** | ✅ Page a channel's uploads (backfill) |
| `channels.list` | **1** | up to **50** | ✅ Resolve channel → uploads playlist + title |
| `search.list` | **100** | up to 50 | ❌ **BANNED** — never use |

**Worked example (metrics sweep):** ~10,000 videos ÷ 50 per call = **200 calls = 200
units**. Even run **every 12 hours** (2×/day) that is **400 units/day** — well under 10,000.

---

## 3. Approved endpoints — exact usage

Use these `part` values. Requesting extra parts does **not** raise quota cost, but keep
parts minimal for clarity and payload size.

### 3.1 `videos.list` — details + metrics (the workhorse)

```
GET https://www.googleapis.com/youtube/v3/videos
  ?key=<YOUTUBE_API_KEY>
  &id=<id1,id2,…,id50>                       # comma-joined, MAX 50 ids per call
  &part=snippet,contentDetails,liveStreamingDetails   # ingestion (existing)
  # OR for metrics-only refresh:
  &part=statistics                            # views / likes / comments
  &maxResults=50
```

- **Ingestion** (existing, `src/ingestion/youtube.ts` `fetchVideoDetails`): `snippet`
  (title, description, channelId, channelTitle, publishedAt), `contentDetails` (ISO-8601 duration),
  `liveStreamingDetails` (`actualStartTime`).
- **`snippet.channelId` decides the host** (#583), never the feed or list a video was found
  in: a feed can list a collab that another channel uploaded.
- **Metrics refresh** (new, see [ARCHITECTURE §6](./ARCHITECTURE.md)): `part=statistics`
  → `viewCount`, `likeCount`, `commentCount`, `favoriteCount`. UPSERT into `video_stats`.
- **Counts may be missing.** `likeCount`/`commentCount` can be hidden by the uploader and
  are then absent from the response — treat columns as **nullable**, never assume presence.
- A requested id that no longer exists is simply **omitted** from `items` — reconcile by id,
  don't assume positional alignment.

### 3.2 `playlistItems.list` — a channel's uploads (backfill only)

```
GET .../youtube/v3/playlistItems
  ?key=<KEY>&playlistId=<uploadsPlaylistId>&part=contentDetails&maxResults=50&pageToken=<…>
```

Page newest-first with `nextPageToken`; stop early once ids are already in the DB.

### 3.3 `channels.list` — resolve a channel (backfill / registry)

```
GET .../youtube/v3/channels?key=<KEY>&part=snippet,contentDetails&id=<UC…>
# or &forHandle=<@handle>
```

Returns the title + the `contentDetails.relatedPlaylists.uploads` id.

### 3.4 RSS fallback — zero quota

`https://www.youtube.com/feeds/videos.xml?channel_id=<UC…>` returns the latest ~15 video
ids with **no API key and no quota cost**. Used by the incremental poll to discover new
ids before hydrating them with one `videos.list` call. A feed that can't be read or isn't
valid is an error, never "no new videos" (#325). Prefer RSS for *discovery* of
recent uploads; use the API for *hydration* and *metrics*.

---

## 4. Mandatory implementation patterns

When writing any code that calls the YouTube API:

1. **Batch to 50.** Chunk ids into groups of ≤50 before each `videos.list` call. Never
   loop one id per call.
2. **Reuse the shared client.** Add to / reuse [`src/ingestion/youtube.ts`](../src/ingestion/youtube.ts);
   do not hand-roll a second YouTube client. It already implements batching, retry, and
   RSS.
3. **Use the shared retry helper.** [`src/ingestion/retry.ts`](../src/ingestion/retry.ts)
   (`withRetry`, `HttpError`, `isRetryableError`). The YouTube client
   (`classifyYouTubeError` in `youtube.ts`) decides a 403 or 429 by the `reason` in the
   error body (#326):
   - **Spent quota** — `quotaExceeded`, `dailyLimitExceeded` or `dailyLimitExceededUnreg`,
     on a 403 or 429: **fails straight away** (do not hammer). It only comes back at
     midnight Pacific. This wins if the body also names a rate limit.
   - **Short-term rate limit** — `rateLimitExceeded` or `userRateLimitExceeded` on a 403
     or 429, or any other 429: **retried**, up to 4 times. Each wait is the `Retry-After`
     header (seconds or an HTTP date) when there is one, else the usual growing waits.
     A `Retry-After` over **30 seconds** (`YOUTUBE_MAX_RETRY_AFTER_MS`) fails straight away.
   - **Any other 403** (a bad key, a disabled API) and other 4xx: fail straight away.

   Besides the listed reasons, the whole body is searched for these names, so a quota
   name in the message also means a spent quota. Callers decide by the error's `limit`
   (`youtubeLimitOf`), never by searching its message. The metrics sweep shares one
   stop across its channel and video passes, and passes it as `stopRetrying`: once any
   call finds the quota spent, no batch is started and no retry is sent, even one
   waiting out a `Retry-After`. Requests already sent finish and are counted.

   5xx responses, network errors and malformed JSON are retried with increasing waits.
   A caller's time limit (such as the poll's 30 seconds for `videos.list`, #323) covers
   every retry and wait, including a `Retry-After` wait. RSS reads aren't API calls: they
   also retry a 404 and an invalid feed, and don't retry a 403 or 429.
4. **Key management.** The API key is `YOUTUBE_API_KEY`, supplied as a **GitHub Actions
   secret** (or, for AWS jobs, an **SSM SecureString**) and `.env.local` for local scripts. Never hardcode it; never expose
   it to the client bundle (`server-only` boundary).
5. **Idempotent persistence.** All writes are **UPSERTs** keyed on the YouTube id
   (`streams.id` / `video_stats.video_id`) so jobs are safe to re-run and overlap.
6. **Fail visibly.** Aggregate per-run counts and fail the job (on GitHub Actions or AWS) on threshold
   breach (e.g. any hard-cap 429), mirroring `incremental-ingest.yml`.

---

## 5. Where this runs (and where it must NOT)

| Context | YouTube API allowed? |
| --- | --- |
| GitHub Actions scheduled job (`*.yml` → script/endpoint) | ✅ Yes — for each job that hasn't moved to AWS |
| AWS scheduled job (`infra/aws/scheduled-jobs.yaml` → script/endpoint) | ✅ Yes — only for approved jobs, with their GitHub workflow off and no unfinished GitHub run, **including test runs**. Periodic fetching happens only here and in the row above |
| `src/scripts/*.ts` run by an operator or a scheduled job | ✅ Yes |
| `src/ingestion/*` modules (called by the above) | ✅ Yes (library code) |
| Page Server Components / `use cache` reads / `src/proxy.ts` | ❌ **Never** — read the DB only |
| Vercel Cron | ❌ Not used (Hobby = once/day; we use GitHub Actions and AWS) |

---

## 6. Checklist before writing YouTube-touching code

- [ ] Is this on a background job (GitHub Actions / AWS job / script), not the request path?
- [ ] If it is scheduled, is only one of its two schedules (GitHub Actions or AWS) on? Before any AWS run, including a test, is its GitHub workflow off with no unfinished run?
- [ ] Am I using `videos.list` / `playlistItems.list` / `channels.list` (1 unit), never `search.list` (100)?
- [ ] Are ids batched to ≤50 per call?
- [ ] Am I reusing `src/ingestion/youtube.ts` + `src/ingestion/retry.ts`?
- [ ] Is the write an idempotent UPSERT keyed on the YouTube id?
- [ ] Are hideable counts (`likeCount`, `commentCount`) treated as nullable?
- [ ] Is `YOUTUBE_API_KEY` read from env/secret, never hardcoded or shipped to the client?
- [ ] Did I estimate the per-run + per-day quota cost and confirm it is well under 10,000?

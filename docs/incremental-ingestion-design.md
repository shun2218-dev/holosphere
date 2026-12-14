# Incremental Ingestion — Design Report

_Status: proposal · Author: ingestion investigation · Date: 2026-06-11_

> The channel counts below (73) are from that time. The roster now has 77 (#331).

> **Resolved:** the project is on the **Vercel Hobby** plan. Vercel Cron on
> Hobby runs **at most once per day**, which cannot meet the ~20-min cadence in
> R1. The scheduler is therefore **GitHub Actions cron** (no alternative). The
> Vercel Cron option below is retained only as background/if the plan ever
> upgrades to Pro.

This report covers how HoloSphere should keep its stream data **fresh** going
forward. The historical/back-catalogue path is solved by the backfill CLI
(`src/scripts/seed-historical.ts`). What is **not yet operational in
production** is the recurring pickup of *new* finished streams. This document
records a cross-disciplinary brainstorm, the synthesized requirements and spec,
and ends with a ready-to-paste implementation prompt for a fresh Claude Code
session.

---

## 1. Current state (what already exists)

The incremental pipeline is ~80% built; only the **production scheduler** is
missing.

| Piece | Location | Role |
| --- | --- | --- |
| Channel registry | `GET /api/ingestion/channels` | Returns every rostered talent that has a `youtube_channel_id` (~73 channels), each with an RSS URL. Bearer-authed with `INGEST_API_KEY`. |
| Per-channel poll | `POST /api/ingestion/poll` | For ONE channel: read RSS (latest ~15) → dedup vs DB → hydrate via `videos.list` → Gemini extract → validate → upsert → `revalidateTag(STREAMS_TAG)`. Capped at `POLL_MAX_VIDEOS = 12` per call. |
| Shared core | `src/ingestion/*` | `extract.ts`, `youtube.ts`, `retry.ts`, `candidate.ts` — reused by **both** the backfill CLI and the poll endpoint, so the prompt/logic can never drift. The prompt asks Gemini not to treat a standard list of generation-mates' profile links as evidence that they took part, and to include them when it's unclear (#336). No code enforces this. |
| Scheduler (DEV ONLY) | `n8n/incremental-poll.workflow.json` | `active: false`. Every 30 min: GET channels → split → POST poll per channel. Points at `host.docker.internal:3000` — i.e. a **local Docker** n8n, not a deployed scheduler. Its POST node has no setting to continue after an error, so one failed poll, such as a 502 for an invalid feed, may stop the remaining channels. |
| Auth | `src/ingestion/auth.ts` | Constant-time Bearer check against `INGEST_API_KEY`; fails closed when unset. |

**The gap:** nothing drives `/api/ingestion/poll` in production. The n8n flow
only runs on a developer's laptop against `localhost`. So once the app is on
Vercel, new streams are never picked up automatically — exactly the "batch
process via a separate API" the team flagged.

**Design constraint already satisfied by the existing code:**
- **Idempotent.** Upsert is keyed on the YouTube video id; re-running is safe.
- **Dedup gate.** A video already in the DB never re-pays Gemini.
- **Cache-correct.** A successful ingest marks `STREAMS_TAG` stale (`'max'` since
  #310), so the dashboard reflects new data without a rebuild: the next visit starts
  the refresh, and the visit after it shows the new data.
- **Bounded.** 12 videos/call keeps each invocation well under any serverless
  time limit.

---

## 2. Problem statement

> New streams should appear on the dashboard within a small, predictable delay
> after they finish, across all ~73 channels, **without** standing infra, with
> minimal YouTube/Gemini quota, and without re-processing what we already have.

The non-obvious wrinkle that shapes everything below: **a video is only
ingestible once the stream has *finished***. The poll skips any item with
`durationMin <= 0` (live/upcoming/premiere placeholders have no real duration).
A stream therefore has to be *re-polled* until YouTube finalises its VOD
duration. The existing dedup gate handles this for free — a not-yet-finished
video isn't in the DB, so each poll re-attempts it — but it makes **cadence**
and **"give up" semantics** the two key decisions.

---

## 3. Cross-disciplinary brainstorm

Five specialist perspectives were taken in turn. Points that survived into the
spec are tagged **→ R#** (requirement number from §4).

### 🧭 Product Manager
- The product is a fan dashboard, not a trading terminal. **"Fresh enough" is
  ~15–30 min after a stream ends**, not seconds. Don't over-engineer for
  realtime. **→ R1**
- The win condition is "new VODs show up reliably without me touching
  anything." Operational simplicity and **zero new paid infra** beat elegance.
  **→ R2**
- A permanently-unprocessable video (see Point 1 / safety blocks) must **not**
  silently burn budget forever or spam error logs — it should be visibly
  quarantined so a human can decide. **→ R6**
- Success metric: median lag between `actualEndTime` and row-appears ≤ 30 min;
  zero manual intervention in a normal week.

### 🎨 Frontend Engineer
- The read path must be untouched. The poll already calls
  `revalidateTag(STREAMS_TAG, 'max')` on ingest (it was `{ expire: 0 }` until
  #310), which is exactly what Cache Components needs — verify nothing in the dashboard caches around it.
- Nice-to-have: a **"data last updated"** signal (e.g. `MAX(updated_at)` or the
  last successful run timestamp) so the UI can show freshness and we can
  eyeball that the scheduler is alive. Low priority, but cheap. **→ R7**
- No client work is required for the core feature; this is a backend/infra job.

### 🛠️ Backend Engineer
- **Reuse, don't rebuild.** The poll and channels endpoints are the contract.
  The only new code is a thin trigger and (optionally) an orchestrator that
  fans out. **→ R3**
- **The finished-stream lag is the spec.** Re-polling recent uploads until they
  finish is correct and already works via the dedup gate. The risk is the **RSS
  15-item window**: a channel that uploads >15 items while a premiere sits
  "upcoming," or a long-scheduled premiere, can fall out of the window before it
  finishes. Mitigate with a periodic wider sweep. **→ R5**
- **Don't re-poll doomed videos forever.** A safety-blocked extraction (Point 1)
  fails every cycle, stays out of the DB, and gets retried on every poll —
  unbounded Gemini calls that never succeed. Need a persisted failure
  marker / dead-letter with a bounded retry count. **→ R6**
- Keep each function invocation small and stateless; never loop all 73 channels
  synchronously inside one request if a timeout is possible — **fan out**. **→ R4**
- Surface a machine-readable per-run summary (the poll already returns counts);
  aggregate them. **→ R7**

### 🏗️ Infrastructure / SRE
- **Scheduler choice is the crux** and is plan-dependent:
  - **Vercel Cron**: native, but **Hobby = once/day max, 2 jobs**; **Pro =
    every-minute, effectively unlimited**. `CRON_SECRET` is auto-sent as an
    `Authorization` header — clean auth.
  - **GitHub Actions cron**: ~5-min floor (best-effort, can lag under load),
    free minutes on private repos, version-controlled, **no always-on infra**,
    and it mirrors the existing n8n fan-out exactly (GET channels → loop → POST
    poll). Plan-independent.
  - **Hosted n8n / VPS**: most flexible, but it's standing infra to run, patch,
    and pay for. Hard to justify for a cron.
  - **Recommendation:** **GitHub Actions** as the primary (plan-independent, no
    infra, mirrors the proven flow); **Vercel Cron** as the alternative when the
    project is on **Pro** and we want one less external system. **→ R3**
- **Quota is not the constraint.** RSS is free (no API units). `videos.list` is
  1 unit/call and only fires when a poll finds fresh ids. Gemini only runs on
  *fresh + finished* videos. Steady state is dominated by actual new videos
  (~tens–low-hundreds/day), not poll frequency. YouTube's 10k units/day has
  comfortable headroom. Gemini's free-tier RPD was estimated for the old model and
  hasn't been checked for the current one (#349, §6). **→ R1**
- **Secrets:** the trigger needs `INGEST_API_KEY` (and `CRON_SECRET` if Vercel
  Cron). Store in GitHub Actions secrets / Vercel env. Never inline. **→ R8**
- **Overlap safety:** runs can overlap harmlessly (dedup + idempotent upsert),
  but add a concurrency guard anyway to avoid stampedes. **→ R4**
- **Observability:** alert on spikes in `geminiFailed` / `quotaExhausted` /
  `dbFailed`, and on "scheduler hasn't run / last-success is stale." **→ R7**

### 🔬 Data / Reliability Engineer
- Point 1's safety block is **non-deterministic** (measured: 0/10 blocked on a
  later run that was blocked during backfill). So a **bounded content-level
  retry** in `extract.ts` will *automatically recover* most such videos on a
  later poll — the incremental system is actually a natural healer here. **→ R6**
- But `extract.ts` today only retries on *prompt-level* `promptFeedback.blockReason`
  and is blind to *candidate-level* `finishReason: PROHIBITED_CONTENT/SAFETY`
  (it surfaces as the generic "no text content"). Fix the detection + add a
  small retry, and emit `finishReason` in the error for diagnosability. **→ R6**
- For the rare *persistently* blocked video, provide a **manual-override path**:
  all deterministic fields come from YouTube; only `participantIds`/`tags` come
  from Gemini, and for a solo stream `participantIds` is just the host. A small
  manual upsert (or a `--video <id>` CLI flag with host-only defaults) closes
  the gap. **→ R6**

---

## 4. Synthesized requirements

| # | Requirement | Driver |
| --- | --- | --- |
| **R1** | Median lag (stream end → row visible) ≤ ~30 min. Cadence **every 15–30 min**; quota is not the binding constraint. _(Relaxed to **every 2h** in v1.8.0: GitHub throttled the `*/20` schedule to ~16×/day in practice, and the GitHub **Free** Actions-minute budget — not freshness — became the binding constraint.)_ | PM, Infra, Data |
| **R2** | No new paid/always-on infrastructure if avoidable. | PM, Infra |
| **R3** | Reuse `/api/ingestion/channels` + `/api/ingestion/poll` unchanged; the scheduler is the only substantial new piece. Primary = GitHub Actions; alt = Vercel Cron (Pro). | Backend, Infra |
| **R4** | Each invocation is small, stateless, and bounded; channels are processed via **fan-out**, not one synchronous mega-request. Overlapping runs must be safe. | Backend, Infra |
| **R5** | Handle the RSS 15-item window: add a **periodic wider sweep** (e.g. weekly `--all` catch-up, or a deeper-lookback poll mode) to reconcile gaps. | Backend |
| **R6** | **No infinite re-poll of doomed videos.** Harden `extract.ts` (detect candidate-level safety blocks + bounded retry + `finishReason` in errors), and add a **quarantine / dead-letter** with a manual-override escape hatch. | Backend, Data, PM |
| **R7** | Per-run summaries are aggregated; alert on failure spikes and on a stale scheduler. Optional "data last updated" surface. | Backend, Infra, Frontend |
| **R8** | Secrets (`INGEST_API_KEY`, `CRON_SECRET`) live in the scheduler's secret store; never inlined. | Infra |

---

## 5. Recommended architecture

### Primary — GitHub Actions scheduler (plan-independent, no infra)

```
.github/workflows/incremental-ingest.yml   (cron: every 20 min)
  └─ job: poll
       1. curl GET  $APP_URL/api/ingestion/channels   (Bearer INGEST_API_KEY)
       2. for each channel (matrix or in-script loop):
            curl POST $APP_URL/api/ingestion/poll
                 -d '{"channelId": "<id>"}'   (Bearer INGEST_API_KEY)
       3. collect the JSON summaries; fail the job (or open an issue / ping)
          if aggregate geminiFailed/quotaExhausted/dbFailed exceed thresholds
```

- A single shell/Node step loops the ~73 channels sequentially (each POST is
  fast; the heavy lifting is server-side and self-bounded). Use a job-level
  `concurrency` group so a slow run never overlaps the next.
- Secrets: `INGEST_API_KEY`, `APP_URL` as repo secrets/vars.
- This is the existing n8n flow, lifted into CI: GET channels → fan out → POST
  poll. No `localhost`, no Docker, no standing service.

### Alternative — Vercel Cron (NOT viable on this project's Hobby plan; Pro-only)

```
vercel.json:
  { "crons": [{ "path": "/api/ingestion/cron", "schedule": "*/20 * * * *" }] }

/api/ingestion/cron  (new thin orchestrator)
  - verify Authorization: Bearer $CRON_SECRET (Vercel auto-sends it)
  - load the channel registry
  - FAN OUT: fire a fetch() to /api/ingestion/poll per channel
    (do NOT loop all 73 inline if it risks the function maxDuration —
     dispatch in small batches, or trigger per-channel invocations)
  - return an aggregate summary
```

- **This project is on Hobby**, where cron runs at most once/day — far too
  coarse for R1 — so this option is **out**; use GitHub Actions. Documented only
  in case the project later upgrades to Pro.
- On Pro, set the route's `maxDuration` appropriately and **fan out** rather
  than looping synchronously, to stay within function limits (R4).

---

## 6. Frequency & quota analysis

- **Cadence: every 20 min** (within the 15–30 min target). A typical stream
  runs 1–3 h; a 20-min poll surfaces the finished VOD within ~20 min of it
  ending. Optional refinement: tighten to 15 min during JST peak hours
  (~18:00–26:00) and relax to hourly overnight — but a flat 20 min is simpler
  and well within quota, so start there.
- **YouTube quota (10,000 units/day default):**
  - RSS read: **0 units** (public feed).
  - `videos.list`: 1 unit/call, batched ≤50 ids, **only when a poll finds fresh
    ids**. In-progress streams re-hydrate each cycle until finished, but even a
    dozen concurrent live streams cost a handful of units/poll. Daily total is
    a few hundred units at most — single-digit % of quota.
- **Gemini quota:** one call per *fresh + finished* video. New finished VODs/day
  across 73 channels ≈ tens to low-hundreds. That was estimated to fit the free-tier
  RPD of the old default model, `gemini-2.5-flash`. **It hasn't been checked for the
  current one, `gemini-3.5-flash-lite` (#349).** The existing `withRetry` + hard-cap detection already
  guards bursts.
- **Conclusion:** cadence is bounded by *freshness preference*, not quota.

---

## 7. Edge cases & reliability

1. **Finished-stream lag** — handled by the dedup gate (re-poll until finished).
   No change needed beyond cadence.
2. **RSS 15-item window (R5)** — a burst of uploads or a long-pending premiere
   can age out before finishing. Mitigate with a **weekly `--all` catch-up**
   (the backfill CLI already pages full history, dedup-skips everything present,
   and only re-attempts gaps for ~free), or a deeper-lookback poll variant.
3. **Safety-blocked / doomed videos (R6)** — see Point 1. Without a fix these
   are retried every poll forever. Required:
   - Harden `src/ingestion/extract.ts`: capture `candidates[].finishReason`,
     treat candidate-level `PROHIBITED_CONTENT/SAFETY/RECITATION/OTHER` like the
     existing prompt-block path (description-stripped retry **+** a couple of
     plain re-attempts, since the block is non-deterministic), and include
     `finishReason` in the thrown error.
   - Persist a **failure marker** (a small `ingestion_failures` table or a
     nullable column) with a retry counter; once it exceeds N, **quarantine**
     the id so polls skip it and it shows up for human review.
   - **Manual-override escape hatch**: a `--video <id>` flag (or tiny script)
     that upserts with deterministic YouTube fields + host-only `participantIds`
     and operator-supplied tags, bypassing Gemini.
4. **Idempotency / overlap** — upsert by id + dedup make overlapping runs safe;
   still add a scheduler-level concurrency guard.
5. **New channel onboarding** — registry-driven, automatic: register the
   `youtube_channel_id`, run the backfill CLI once for history, and the next
   poll picks up new uploads with no scheduler change.
6. **Cache** — `revalidateTag(STREAMS_TAG)` already fires on ingest; confirm the
   dashboard's Cache Components config honours it.

---

## 8. Observability & security

- **Per-run aggregation:** sum the poll summaries (`ingested`, `geminiFailed`,
  `quotaExhausted`, `invalid`, `dbFailed`) per scheduler run; log them and
  alert on threshold breaches. The AWS job also adds up `youtubeFailed` (new videos
  in `videos.list` calls that failed or that we stopped waiting for). It fails on any, and on any lost
  poll response (#323). It also adds up `candidates` (the videos in each feed, saved
  ones included). It fails if any feed can't be read, or if no feed has videos (#325).
  It also adds up the failed answer checks (`answerChecksFailed`). It fails on any, on a
  missing or unknown `answerCheck`, and if `geminiFailed` is 2 or more in a run where
  `ingested + invalid` is 0 (#355). Checks are extra Gemini calls, with at most one for
  each channel request but no total limit. See
  [`AWS_SCHEDULED_JOBS.md`](./AWS_SCHEDULED_JOBS.md#unusable-answers-and-the-answer-check-355).
- **Liveness:** alert if no successful run in > 2 cadences, or if
  `last_successful_ingest` is stale (ties to the optional "data last updated"
  surface).
- **Auth:** `INGEST_API_KEY` for the poll/channels endpoints; `CRON_SECRET` if
  Vercel Cron is used. Both in the scheduler's secret store only.
- **Least surprise:** the scheduler has no write access to anything except via
  the authed endpoints; all DB writes stay behind the validated upsert path.

---

## 9. Open questions (resolve before/at implementation)

1. ~~**Vercel plan?**~~ **RESOLVED: Hobby ⇒ GitHub Actions is the scheduler.**
2. **Quarantine storage:** new `ingestion_failures` table vs a column on a
   staging table vs a flat skip-list? (Recommend a small table + retry counter.)
3. **Catch-up sweep:** weekly `--all` via the same scheduler, or a separate,
   less-frequent workflow?
4. **Alert channel:** GitHub issue / Slack / email / just CI failure?
5. **Peak-hour tiering** now, or start flat at 20 min and tune later? (Recommend
   start flat.)

---

## 10. Implementation prompt (hand to a fresh Claude Code session)

> Copy everything in the block below into a new Claude Code session in this repo.

```
You are implementing PRODUCTION INCREMENTAL INGESTION for HoloSphere — the
recurring pickup of newly-finished YouTube livestreams for ~73 rostered
Hololive channels. Historical backfill already exists
(src/scripts/seed-historical.ts); do NOT touch that path. The per-channel work
also already exists and MUST be reused unchanged unless a task says otherwise:

  - GET  /api/ingestion/channels   -> the channel registry (Bearer INGEST_API_KEY)
  - POST /api/ingestion/poll       -> per-channel: RSS dedup hydrate extract
                                      validate upsert revalidate (cap 12/call)
  - n8n/incremental-poll.workflow.json -> the DEV-ONLY blueprint flow to mirror
  - src/ingestion/{extract,youtube,retry,candidate,auth}.ts -> shared core

READ FIRST (project rule): this is a non-standard Next.js (v16). Before writing
ANY route/config code, read the relevant guide under
node_modules/next/dist/docs/ and heed deprecation notices. Also read AGENTS.md.

GOAL: new finished streams appear on the dashboard within ~20 min, across all
channels, with no new always-on infra, minimal quota, and no reprocessing of
existing rows. Idempotency and the dedup gate already hold — preserve them.

TASKS (each with acceptance criteria):

1. PRODUCTION SCHEDULER — GitHub Actions ONLY. The project is on the Vercel
   HOBBY plan, where Vercel Cron runs at most once/day (too coarse for the
   ~20-min target), so do NOT build a Vercel Cron route or a vercel.json crons
   entry. GitHub Actions is the scheduler.
   - Add .github/workflows/incremental-ingest.yml on a cron of */20 * * * *,
     plus workflow_dispatch for manual runs.
   - Steps: GET /api/ingestion/channels with Authorization: Bearer
     ${{ secrets.INGEST_API_KEY }} against ${{ secrets.APP_URL }} (or vars),
     then for each channel POST /api/ingestion/poll with {"channelId": id}.
     Mirror n8n/incremental-poll.workflow.json's fan-out (GET channels -> loop
     -> POST poll).
   - PROCESS THE ~73 CHANNELS SEQUENTIALLY (one POST at a time), or if you use a
     job matrix, cap it with a very low `max-parallel` (3-5). Do NOT fan out all
     channels at once: parallel polls would exhaust the Vercel HOBBY function
     rate limits and the PostgreSQL connection pool (each poll opens DB
     connections for dedup + upsert). Sequential is the safe default; a small
     `max-parallel` is the upper bound, never more than 5.
   - Add a job-level concurrency group so runs never overlap.
   - Collect each poll's JSON summary; fail the job (or open an issue) if
     aggregate geminiFailed/quotaExhausted/dbFailed exceed a threshold.
   - Document the required secrets/vars (INGEST_API_KEY, APP_URL) in README.
   - ACCEPTANCE: a manual `workflow_dispatch` run polls every channel and
     ingests any new finished VOD; re-running ingests nothing new (dedup holds).

2. HARDEN EXTRACTION against safety blocks (src/ingestion/extract.ts).
   - Capture candidates[].finishReason in the GeminiResponse type.
   - Today only prompt-level promptFeedback.blockReason triggers the
     description-stripped retry; candidate-level finishReason of
     PROHIBITED_CONTENT/SAFETY/RECITATION/OTHER (no text) currently surfaces as
     the generic "Gemini returned no text content" with NO retry. Treat that
     case like the prompt-block case: do the description-stripped retry AND a
     small number (e.g. 2) of plain re-attempts, because the block is
     NON-DETERMINISTIC (verified: a video blocked during backfill returned
     valid JSON 10/10 on a later run). Include finishReason in the thrown error.
   - Optionally add safetySettings BLOCK_NONE for the 4 configurable categories
     (note: PROHIBITED_CONTENT / child-safety is NOT configurable and will not
     be disabled by this — it only helps borderline non-child cases).
   - Extend src/ingestion/extract.test.ts to cover candidate-level blocks and
     the retry-then-succeed path.
   - ACCEPTANCE: a candidate-level safety block triggers the retry path; tests
     cover block-then-recover; error messages name the finishReason.

3. QUARANTINE / DEAD-LETTER so doomed videos aren't re-polled forever (R6).
   - Persist a per-video failure marker with a retry counter in a small
     `ingestion_failures` table. Columns: video_id, channel_id, reason,
     attempts, first_seen, last_seen. `video_id` MUST be the PRIMARY KEY (one
     row per video; the failure-marker upsert keys on it, which also guarantees
     idempotent increments under overlapping runs). On repeated extraction
     failure, increment `attempts`; once it exceeds a threshold (e.g. 5),
     quarantine the id so /poll skips it.
   - Add a Drizzle migration (npm run db:generate) and wire the skip into the
     poll dedup step (skip ids that are ingested OR quarantined).
   - MANUAL-OVERRIDE escape hatch: a `--video <id>` flag for the backfill CLI
     (or a tiny script) that upserts deterministic YouTube fields + host-only
     participantIds + operator-supplied tags, bypassing Gemini, and clears any
     quarantine row.
   - ACCEPTANCE: a permanently-failing extraction is quarantined after N tries
     and skipped thereafter; the override path can still force it in.

4. CATCH-UP SWEEP for the RSS 15-item window (R5).
   - This MUST be a SEPARATE GitHub Actions workflow (e.g.
     .github/workflows/catchup-sweep.yml), distinct from the 20-min incremental
     workflow in Task 1, on a low frequency (e.g. weekly cron + workflow_dispatch).
   - It MUST strictly reuse the EXISTING backfill CLI
     (src/scripts/seed-historical.ts) with --all and no --force per channel. Do
     NOT add a "deeper-lookback poll mode" and do NOT modify
     /api/ingestion/poll, /api/ingestion/channels, or the shared ingestion
     modules to handle deep lookback. The deep-history reconciliation belongs to
     the CLI alone; the poll endpoint stays scoped to the RSS window. The dedup
     gate keeps the sweep cheap (existing rows skip Gemini).
   - ACCEPTANCE: a gap older than the RSS window is reconciled by the separate
     sweep workflow via the CLI, with the poll endpoint left untouched and no
     reprocessing of existing rows.

5. OBSERVABILITY (R7).
   - Aggregate poll summaries per scheduler run; alert on failure-count spikes
     and on a stale scheduler (no success in > 2 cadences). Optionally expose a
     "data last updated" value (max updated_at or last successful run).

CONSTRAINTS:
- Reuse the shared src/ingestion modules; never duplicate the prompt or upsert.
- Keep every serverless invocation small and bounded; fan out, don't loop 73
  inline if a timeout is possible.
- Secrets only via the scheduler's secret store (INGEST_API_KEY, CRON_SECRET).
- Run `npm run lint` and `npm test` before declaring done; add/extend tests for
  every new branch (extraction retry, quarantine skip, override).
- For local prod-targeting runs the CLI uses ENV_FILE=.env.production.

DELIVERABLES: the workflow file(s), the extract.ts hardening + tests, the
quarantine table/migration + poll wiring + override flag, the catch-up sweep,
README updates for secrets and operations, and a short note on how to verify a
full cycle end-to-end.
```

---

### Appendix — the retrieval command for the one already-skipped video

`4R4Yizem9O0` (Koyori, 2022-03-26) was skipped by a non-deterministic
candidate-level `PROHIBITED_CONTENT` safety block. It now extracts cleanly
(measured 10/10). Re-fetch it with existing tooling — `--all` pages the full
history, the dedup gate skips everything already present (no Gemini cost), and
only the gap is re-attempted.

> **Don't run these commands now.** They can use Gemini for every video that isn't in
> the database yet, and the model has changed (#349). The second one also writes to
> production, so it needs the operator's approval.

```bash
# local DB
npx tsx src/scripts/seed-historical.ts \
  --channel UC6eWCld0KwmyHFbAqK3V-Rw --host hakui-koyori --all

# production DB
ENV_FILE=.env.production npx tsx src/scripts/seed-historical.ts \
  --channel UC6eWCld0KwmyHFbAqK3V-Rw --host hakui-koyori --all
```

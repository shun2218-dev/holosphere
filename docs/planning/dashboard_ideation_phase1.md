# Dashboard Ideation — Phase 1: Free Ideation

_Status: brainstorm artifact (NOT a spec) · Audience: product, design, data, community · Session date: 2026-06-17_

> **What this is.** The raw output of a Phase 1 *free ideation* workshop held to imagine
> new dashboard features now that production `video_stats` (current views / likes /
> comments) and `video_stats_history` (delta-on-change time series of the same trio) are
> unlocked.
>
> **What this is NOT.** This document deliberately **ignores implementation feasibility,
> backend complexity, quota, and running cost** (per the session rules). Nothing here is
> committed. Everything is a candidate to be pressure-tested in:
> - **Phase 2** — Technical refinement & feasibility check (Dev / Data team).
> - **Phase 3** — Final evaluation (operational cost × user demand × uniqueness) & roadmap prioritization.

Related context: [`docs/UX_STRATEGY.md`](../UX_STRATEGY.md) (personas + the no-shaming
principle), [`docs/YOUTUBE_ANALYTICS_SPEC.md`](../YOUTUBE_ANALYTICS_SPEC.md),
[`docs/UI_SPEC.md`](../UI_SPEC.md). The data this session draws on lives in
`video_stats` and `video_stats_history` (see `src/db/schema.ts`).

---

## 0. The new raw material

What we're newly free to play with:

| Source | Shape | What it unlocks |
| --- | --- | --- |
| `video_stats` | Latest snapshot: `view_count`, `like_count`, `comment_count` per video | "Where does it stand **now**?" |
| `video_stats_history` | `(video_id, captured_at)` rows written **only when a count changed** | "How did it get here — and how fast?" |

The unlock is the **second derivative of fandom**: not just *how big*, but *how fast*,
*when it surged*, and *what woke it back up*. Three metrics × time = velocity, ratios,
spikes, and trajectories. Every idea below is judged on whether it genuinely needs the
**time axis** — a static bar chart is not the goal.

---

## 1. The Discussion

> Participants — **PM** (Product Manager), **UX** (UX/UI Designer), **DS** (Data
> Scientist), **CM** (Community Manager / resident hardcore fan).

**PM:** Okay, ground rule for today — no "we can't because the cron only runs twice a
day." Dream first, cut later. We just unlocked time-series on views, likes, and comments.
What's the single most *valuable* thing we can build that we literally could not build a
month ago?

**DS:** Mathematically, the most underused thing in this whole product is the **first
derivative**. We have millions of view counts but we only ever show the final number. The
moment you have `captured_at`, you can compute *velocity* — views-per-day, likes-per-day.
A video at 2M views that's flat is a totally different story from a video at 800K that's
climbing 50K/day. Right now we render them identically.

**CM:** Oh, that's exactly how fans talk. Nobody on X says "this video has 1.2 million
views." They say "**it's blowing up right now**," "this is climbing crazy fast," "we need
to get her to 1M before the anniversary stream." Fandom is a *verb*. It's momentum.

**UX:** So the hero emotion isn't "big," it's "**rising**." That changes everything
visually. A static number is a tombstone. A line tilting upward, a little flame icon, a
counter that ticks — that's *alive*. I want the dashboard to feel like it has a pulse.

**PM:** Let's name that. Idea one: a **"Now Rising / Viral Velocity"** view. Surface what's
gaining the fastest *right now*, not what's biggest all-time.

**DS:** And critically — velocity normalizes for age. A 4-year-old legendary stream and a
clip from yesterday can sit on the same leaderboard if both are *currently* accelerating.
That's only possible with `video_stats_history`.

**CM:** Careful though — our golden rule is no shaming. If you make a "fastest" board, the
small talents never appear and it becomes a popularity contest the big-3 always win.

**DS:** Easy fix, and it's actually *more* interesting statistically: rank by velocity
**relative to the talent's own baseline**. "This video is growing 4× faster than Talent
X's typical video." Now a 30K-view rising star and a 3M-view megastar can *both* be having
a personal breakout. Z-scores against each talent's own history.

**UX:** I love that — "**personal best**" energy instead of "leaderboard" energy. Same
data, totally different feeling. Devotees see *their* oshi shine, not just the top dogs.

**PM:** Good. Park that. Next — likes and comments are sitting right there next to views.
Are we doing anything with them?

**CM:** This is the big one for hardcore fans. Raw views are vanity. What the *real*
fandom is proud of is **engagement** — "look how many people actually liked and commented,
not just clicked." A 500K-view video with an insane like ratio is a flex. Fans literally
mass-like videos as a *coordinated act of love* before milestone streams.

**DS:** So compute ratios over time: `likes / views` and `comments / views`. The like
ratio is a "**density of affection**." The comment ratio is "**density of conversation**"
— how badly people needed to *say something*. And because we have the time series, we can
watch those ratios *move*. A video where the comment ratio keeps climbing months later? That's
a video people keep coming back to argue and reminisce about.

**UX:** Two distinct emotions there. Likes = warmth, a quiet thumbs-up of love. Comments =
a crowd that *had to speak*. I'd visualize them differently — likes as a soft glow,
comments as a buzz. Don't merge them into one "engagement score" mush.

**PM:** Name it.

**UX:** "**Devotion Index**" — or in JP flavor, an *aisare-do* (愛され度, "how-loved")
meter. Per video and rolled up per talent.

**CM:** Fans will screenshot that and fight about it lovingly. Approved.

**DS:** Now let me throw a curveball. Time series unlocks something nobody's mentioned:
**anomalies on OLD content.** Most videos decay — fast growth, then a long slow tail. But
every so often a dormant 2-year-old video *suddenly* re-accelerates. Why? A clip went
viral on TikTok. A meme resurfaced. The talent referenced it on stream. A graduation
made people revisit old kamige.

**CM:** YES. The fandom *lives* for this. "Why is everyone watching this 2021 karaoke
again??" — that's a top-tier tweet. Rediscovery is pure dopamine. And after a graduation
announcement, fans pilgrimage back through the whole back catalog. You'd see it in the
data as a wave of old videos lighting up at once.

**DS:** That's an anomaly-detection problem on `video_stats_history` — flag videos whose
recent velocity massively exceeds their long-run decay trend.

**UX:** Visually this is a *resurrection*. A flatline that suddenly spikes. I want it to
feel like finding buried treasure — "**This classic is having a moment.**"

**PM:** Idea three: "**The Comeback / Sleeper Hit Detector.**" Old videos waking up.
That's genuinely unique — no other fan site does this because nobody else is storing the
time series.

**CM:** Can I add the emotional flip-side? Fans are *obsessed* with milestones. Road to
1M. Road to 100M channel views. People set alarms. There are countdown streams.

**DS:** And now we can **predict** them. Fit the recent velocity, extrapolate, and give an
ETA. "At the current pace, this hits 1,000,000 views in about 9 days." It's a regression
on the time series — the better the data, the tighter the estimate.

**UX:** A **live countdown** is incredibly sticky. A progress ring filling toward the next
round number, a "T-minus 9 days" caption. People will come back daily just to watch the bar
creep. That's retention gold.

**PM:** And it ties into the milestones we *already* celebrate — but those are
backward-looking ("you did it!"). This is forward-looking ("it's coming!"). Anticipation +
celebration is the full loop.

**CM:** Just — truthfully. Don't promise "1M tomorrow!" and have it stall. Fans will roast
inaccurate hype. Show a range, show the pace honestly.

**DS:** Confidence band, not a single date. Agreed.

**PM:** Idea four: "**Milestone Crystal Ball / Road to ___.**" Trajectory-based countdown.

**UX:** Now can I be greedy and ask for the *storytelling* piece? Everything so far is
"what's happening." I want "**what happened.**" We have the full history — let me replay
it. A time machine. Scrub a slider and watch a talent's videos race up the chart;
annotate the moments where comment velocity exploded — those are the *emotional events*. A
collab, a 3D debut, a graduation, a viral clip — each leaves a fingerprint in the spike.

**DS:** Comment-velocity spikes as an **event detector** — that's elegant. The data tells
you *when something happened* without anyone tagging it. You'd literally see graduation day
as a cliff in the comment rate.

**CM:** That would make fans *cry*, in the good way. Replaying your oshi's journey, seeing
the night the whole fandom showed up in the comments... that's a year-in-review you'd share
every single time.

**UX:** "**Resonance Replay**" — an animated, scrubbable timeline of the trio, with the big
emotional spikes called out as chapters.

**PM:** That's five strong concepts and they're not redundant — velocity (now), ratios
(quality of love), comebacks (rediscovery), milestones (anticipation), replay (memory).
Each one *needs* the time axis. Before we close: any glue idea that ties the fandom's
*collective* behavior together?

**DS:** One bonus. Because the metrics-sweep snapshots the *whole roster at the same
timestamps*, you can sum velocity across all videos to get a **fandom-wide pulse** — total
views/likes/comments-per-hour for all of Hololive as a single living heartbeat. And when a
big collab drops you'd see the whole line jump.

**CM:** "Is the fandom awake right now?" — a global heartbeat banner. Fans would treat it
like a stock ticker for their hearts.

**UX:** Beautiful ambient hero for the homepage. Park it as a bonus.

**PM:** Locking it. Five primary ideas + one bonus. Scribe — write it up.

---

## 2. Key Insights

1. **The unlock is *momentum*, not magnitude.** The product currently renders a flat,
   final number. Fans think and tweet in *verbs* — "blowing up," "climbing," "we need to
   get her to 1M." The single biggest value of `video_stats_history` is exposing the
   **first derivative** (velocity) of every metric.
2. **Velocity normalizes away age and size** — the only fair way to honor the no-shaming
   principle. Rank by growth **relative to each talent's own baseline** (z-score), so a
   30K-view rising star and a 3M-view megastar can *both* be having a personal breakout.
   "Personal best," not "leaderboard."
3. **Views are vanity; likes and comments are love — and they're two *different* loves.**
   `likes/views` = density of affection (warmth); `comments/views` = density of
   conversation (the crowd that *had* to speak). Keep them visually distinct; do not
   blend into one "engagement score."
4. **The time series makes *old* content interesting again.** Anomaly detection on dormant
   videos that suddenly re-accelerate ("comebacks") is genuinely unique — no rival fan
   site stores the history needed to find them. Rediscovery is top-tier fandom dopamine.
5. **Anticipation completes the celebration loop.** Existing milestone features are
   backward-looking ("you did it!"). Trajectory extrapolation adds the forward-looking
   half ("it's coming — T-minus 9 days"), which is uniquely sticky for daily retention.
6. **Comment-velocity spikes are a free, unsupervised *event detector*.** A graduation, a
   3D debut, a viral clip, a collab — each leaves a fingerprint in the comment rate. The
   data reveals *when something happened* with no manual tagging.
7. **Honesty is non-negotiable** (UX_STRATEGY truthful-data principle). Predictions must
   show a range/confidence, never a false-precise hype date. Fans punish inaccurate hype.

---

## 3. The Strongest Ideas

### Idea 1 — "Now Rising" / Viral Velocity Tracker
- **Concept:** A live board of what's *accelerating* right now, ranked by **views-per-day
  relative to each talent's own baseline** (z-score), not by raw size. A 30K rising star
  and a 3M megastar can share the spotlight if both are personally breaking out. Little
  flame/upward-tilt motifs; the number *ticks*.
- **Why it's great:** Matches how fans actually talk ("it's blowing up"). Velocity
  normalizes for video age and talent size, so it's the most *no-shaming-compatible* form
  of ranking we have. Turns a static tombstone number into something with a pulse.
- **Metrics used:** `views` time series → 1st derivative (velocity); baseline = each
  talent's historical per-video velocity distribution (z-score). Likes/comments velocity
  as secondary sort.

### Idea 2 — "Devotion Index" (愛され度 / aisare-do)
- **Concept:** Per-video and per-talent **engagement-density** meter built from two
  distinct signals tracked over time: `likes/views` (warmth) and `comments/views`
  (conversation). Visualized as two separate textures — a soft glow vs. a buzz — and shown
  as a *trend* (is the love getting denser over time?), not a single static ratio.
- **Why it's great:** Hardcore fans treat engagement as the *real* flex over vanity views,
  and mass-liking is a coordinated act of devotion. Honors small talents — a modest-view
  video can have an elite devotion ratio. Highly screenshot-and-share-able.
- **Metrics used:** `likes`, `comments`, `views` (ratios), all three over time to show the
  ratio's *trajectory*.

### Idea 3 — "The Comeback" / Sleeper-Hit Detector (伝説の復活)
- **Concept:** Anomaly detection over `video_stats_history` that flags **dormant older
  videos suddenly re-accelerating** — a clip went viral elsewhere, a meme resurfaced, the
  talent referenced it on stream, or a graduation sent fans back through the catalog.
  Presented as "buried treasure resurfacing": a flatline that abruptly spikes.
- **Why it's great:** Pure rediscovery dopamine — "why is everyone watching this 2021
  karaoke again??" is a top-tier tweet. **Genuinely unique**: only possible because we
  store the time series no other fan site keeps. Surfaces the long tail that static
  all-time charts bury forever.
- **Metrics used:** `views` time series; flag when recent velocity ≫ the video's long-run
  decay trend (anomaly vs. expected decay). Comment-velocity confirms it's an *event*, not
  noise.

### Idea 4 — "Milestone Crystal Ball" / Road to ___
- **Concept:** Trajectory-based **ETA + live countdown** to the next round-number milestone
  (1M views, 100M channel views, etc.). A progress ring fills toward the target with a
  "T-minus ~9 days (range)" caption. Pairs with existing *backward-looking* milestone
  celebrations to close the anticipation→celebration loop.
- **Why it's great:** Anticipation is uniquely sticky — fans set alarms and run countdown
  streams. A bar that visibly creeps daily is premium retention bait. Extends the milestone
  feature we already ship from "you did it!" to "it's coming!"
- **Metrics used:** Any of `views`/`likes`/`comments` time series → fit recent velocity →
  extrapolate to next threshold, **with a confidence band** (never a false-precise date).

### Idea 5 — "Resonance Replay" (an emotional time machine)
- **Concept:** A **scrubbable, animated replay** of a talent's journey — videos race up the
  chart as you drag the timeline — with the big **comment-velocity spikes auto-annotated as
  chapters** (collab, 3D debut, graduation, viral moment). The data itself surfaces the
  emotional events; no manual tagging needed.
- **Why it's great:** Shifts from "what's happening" to "**what happened**" — pure
  storytelling and memory. A shareable, tear-jerking year-in-review that fans replay and
  post every time. Showcases the full depth of the history in one signature view.
- **Metrics used:** All three over the full time range; **comment velocity** as the
  unsupervised event detector that defines the chapter markers.

### Bonus — "Fandom Pulse" (global heartbeat)
- **Concept:** Because the metrics sweep snapshots the whole roster at the *same*
  timestamps, sum velocity across all videos into a single **roster-wide heartbeat** —
  total views/likes/comments-per-hour for all of Hololive — as an ambient homepage hero.
  Big collabs make the whole line jump.
- **Why it's great:** "Is the fandom awake right now?" — a stock-ticker for the collective
  heart. Strong ambient/brand moment; ties every individual stat into one living whole.
- **Metrics used:** Roster-wide aggregate velocity of all three metrics over time.

---

## 4. Idea-to-Insight Coverage

| Idea | Uses time-series? | Views | Likes | Comments | No-shaming-safe |
| --- | --- | --- | --- | --- | --- |
| 1. Now Rising | ✅ velocity | ✅ | ○ | ○ | ✅ baseline-relative |
| 2. Devotion Index | ✅ ratio trend | ✅ | ✅ | ✅ | ✅ ratio favors small talents |
| 3. The Comeback | ✅ anomaly | ✅ | ○ | ✅ (confirm) | ✅ rewards back-catalog |
| 4. Crystal Ball | ✅ extrapolation | ✅ | ✅ | ✅ | ✅ everyone has a "next" target |
| 5. Resonance Replay | ✅ full replay | ✅ | ✅ | ✅ event detect | ✅ personal journey |
| Bonus. Fandom Pulse | ✅ aggregate | ✅ | ✅ | ✅ | ✅ collective, not ranked |

---

## 5. Next Steps

- [ ] **Human review of this document** (you are here) before advancing.
- [ ] **Phase 2 — Technical refinement:** Dev/Data assess feasibility against the real
      metrics-sweep cadence, `video_stats_history` density (delta-on-change), quota, and
      the request-path / `use cache` rules in `docs/YOUTUBE_API_RULES.md`.
- [ ] **Phase 3 — Prioritization:** score each idea on operational cost × user demand ×
      uniqueness; cut to a roadmap.

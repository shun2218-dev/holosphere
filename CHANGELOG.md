# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

Release flow: changes accumulate under **Unreleased** as they merge into
`develop`; cutting a release moves them under a new version heading on the
`release/vX.Y.Z` branch (see `docs/WORKFLOW_RULES.md` §3).

## [Unreleased]

## [1.42.0] - 2027-01-02

### Changed

- 「よく遊ぶゲーム」 on a talent's page only has games, without cooking and other topics. The four they
  play most each have their newest stream with its picture; the others are links below (#707).
- "ARK" and "ARK: Survival Evolved" are one game, on a talent's page and on the tag's own page (#707).
- The filter of the music page is groups of checkboxes: kind of video, kind of song, people and
  branch. Several values can be checked in each, a video shows when it is any of them, and every
  number is that value's own. 「〜も」 and 「〜のみ」 are gone. On a phone the choices are behind a
  「絞り込み」 button with what is checked beside it. Old links keep their meaning, except that a
  karaoke Short now counts as a Short only, here and on a song's page (#708).

## [1.41.1] - 2027-01-02

### Fixed

- The list of songs is fast again. Since 1.41.0 every visit read the whole music catalog for the
  pictures; the nightly job now chooses them (#706).

## [1.41.0] - 2027-01-01

### Changed

- The list of songs and the two song lists under the music page show each song with a picture, in rows
  without boxes. The list of songs has its first song's picture behind it (#652).
- 「ブランチごとに見る」 on a song's page shows the talents' pictures instead of coloured dots (#652).
- The page for an unknown address has a blue background, and says 「ページが見つかりませんでした。」 (#652).
- Every page below a list has a breadcrumb trail right under the nav, always at the same place, such
  as 「ホーム › タレント › 兎田ぺこら › 歌」, in place of a "back" link whose place and wording
  differed from page to page. A song's page now leads to the list of songs too (#701).

### Fixed

- The four pictures at the top of a talent's music page no longer have a gap between the two rows on
  a PC (#701).

## [1.40.1] - 2027-01-01

### Changed

- Components, their files and their Storybook groups are named after what they show, and pieces that
  several pages repeated are shared. Nothing looks different (#669).

### Fixed

- Every song's page, talent's music page and branch page was saved in Vercel's cache together with
  the whole music catalog, about 950 KB each. They now keep only what they show, some 20 to 50 KB in
  a local build. The pages look the same (#697).

## [1.40.0] - 2026-12-31

### Added

- **A talent's page** links to their X account, and to their second one if they have it. The YouTube
  button has YouTube's icon (#670).

### Changed

- **A song's page** shows its wide videos and its Shorts apart, each in its own shape, under two
  headings when it has both. A wide video no longer sits in a vertical box (#671).

## [1.39.1] - 2026-12-31

### Changed

- **CI** runs its test jobs at the same time, and skips them when the same files have already passed,
  as after a merge or when a release goes back into `develop` (#672).

### Fixed

- Every page preloaded some 200 files of the Japanese font. They filled the connection, so the next
  page, or "show the rest" on a song's page, could wait forever. A page now loads only the files that
  its text needs (#674).

## [1.39.0] - 2026-12-31

### Added

- **「本日開催」** ("Today") is beside the date of a live on a day with a show: on `/lives`, on a talent's
  and a branch's page, and on the live's own page. A tour has it only on the days of its stops (#660).

### Changed

- **A branch's page** is new (#651): its groups with the year each one started and its active members,
  the next three lives, the newest songs, the birthdays and anniversaries of the next 30 days, who
  graduated, and the branch's totals. JP, EN and ID are linked from the title's row, and the branch
  headings on `/talents` lead here. It no longer reads every stream.

### Fixed

- **`repair-phantom-mates.ts --apply`** also refuses a plan when a video's length changed since the
  preview, or when a mate's new video is one that YouTube's description linked to then. A video of both
  Fuwawa and Mococo now speaks for each of them. Plans made before this can't be applied (#663).

## [1.38.0] - 2026-12-30

### Added

- **`repair-phantom-mates.ts --to <date>`** ends the selected days, and `--measure` writes three tables
  to label by hand from the database alone: likely real collabs, a random sample of all, and one of
  those that a preview could still remove. `--score` compares a plan with the labelled tables, one
  sample at a time, and says when there is too little to prove anything (#336).
- **The header's menu** is now on every screen size and has the whole site: each section with its other
  views, the tags and the three branches. It slides in from the right over the page, which no longer
  moves, and closes on a press outside it, on Escape and on any link (#636).
- **The footer** also links to the lives, so every section can be reached without JavaScript (#636).

### Changed

- **Japanese words** (#655): 「楽曲」 is now 「歌」, in the titles, the menu and the page descriptions. Four
  headings are shorter: 「開催予定」 and 「開催済み」 over lives, 「誕生日・記念日」 on the activity
  page, and 「次の記念日」 on a talent's page. In search results, the page of songs is
  「ホロライブの歌」 (#658).
- **The titles of the main sections** are English on the Japanese site too, in a new wide typeface with
  the Japanese word small beside them: 「Music 歌」, 「Talents タレント」, 「Lives ライブ」 and
  「Tags タグ」. The menu's four main links say the same, and the links in the header and the footer are English. The count
  of videos moved from the title to right above the list, with the order (「2,380本　新しい順」), and
  the song list has it too, instead of its introduction (#650).
- **The list pages start the same way** (#641): the title and the view switch, then
  the search, the filters and the list, at the same heights and widths on `/music`, `/talents` and
  `/lives`. The song list, the activity, the collabs, the calendar, the tags and the branches follow.
  There is one view switch, a square frame, and 歌 has it too (動画, 曲の一覧). The talents'
  アバター are as wide as the search field from 768px. The introduction on `/lives` is gone.
- **The language switch** shows only the other language, with a globe, and no longer looks like the page
  you are on. It keeps the view and the filters. タグ moved from the header into the menu (#636).
- **The Japanese site** says 「ブランチ」 again instead of 「支部」 for JP, EN and ID (#642).
- **The README** gives the site's new address, https://holosphere-fan.com.
- **The pager** no longer shows a dim icon where there is no page to go to: the first page has no "<"
  and the last page has no ">". Both ends now have three numbers, such as "1 … 98 99 100" (#639).
- **`repair-phantom-mates.ts`** no longer keeps everyone only for the hashtag "#holoCouncil", which is
  also on streams that the hosts did alone. Any other sign still keeps them. Plans made before this
  can't be applied (#336).
- **`repair-phantom-mates.ts --apply`** needs `--number`, the number printed on the list that was read,
  and not shown on the screen. It looks at the mates' own videos again before it writes, and refuses
  the whole plan if one now speaks for someone it would remove (#336).

### Fixed

- **Shirakami Fubuki** is now in both the 1st generation and Gamers: in both lists, and with both names
  wherever a talent's group is shown (「JP 1期生・ゲーマーズ」, "JP Gen 1 & Gamers"). The branch lists and
  the head counts still have each talent once (#654).
- **When the Gemini prepaid credits run out**, the ingest, the backfill and the repair scripts say so
  again, and all but the ingest stop early. Google now answers with HTTP 402 instead of 429, which they didn't know (#645).
- **`repair-phantom-mates.ts`** also keeps everyone when a line of only that video, such as "Starring:",
  "Talents:", "Performers:" or "Line up", is anywhere in the description, and keeps someone whose own
  video from the same time names the host or shows the same event. It leaves alone a video whose saved
  start or length isn't the one YouTube has. A list with nothing to remove no
  longer gives a reason. Plans made before this can't be applied (#336).

## [1.37.0] - 2026-12-30

### Added

- **`repair-phantom-mates.ts --preview-list <file>`** plans to take Tsukumo Sana, and nobody else, off
  the videos on a list the owner checked, all from after her graduation. It only reads the database,
  and also shows what it left out and which videos with her aren't on the list (#336).

### Changed

- **The search fields** on the home page, `/music`, `/talents` and the collab picker are now the size of
  the one on `/lives`. While someone types, the underline gets thicker instead of a box showing. The
  field on `/lives` says "Performer name", and the one in a talent's song list has larger text and a
  clear focus ring (#632).
- **The pager of `/music` and `/music/songs`** has icons for the previous and the next page, and no
  longer repeats the count that is above the list. On phones its numbers stay on one row at 390px
  (#630).

### Fixed

- **`repair-phantom-mates.ts`** keeps everyone when a line of only that video, such as "Starring:",
  introduces people just above a repeated list of links (with at most three repeated lines between
  them). Plans made before this can't be applied (#336).

## [1.36.0] - 2026-12-30

### Added

- Hakui Koyori 1st Live “Dream Spark” has a setlist: the 19 of its 21 songs that the official report
  names (#621).

### Changed

- **`repair-phantom-mates.ts`** knows a host's list of links to their whole generation by its shape, no
  longer takes the "with" of a rights notice for a collab, and has a title rule for Tsukumo Sana alone,
  after her graduation. More title words keep people (Minecraft, servers, open VC, holoEN…), only a
  person's own account counts as their page, and the list says which word matched. Plans made before
  this can't be applied (#336). The first run in production, on 2026-12-30, removed 272
  participant entries from 89 videos.

### Fixed

- **Short covers and originals are no longer taken for karaoke streams** (#624). About 350 music
  videos of up to 14 minutes were hidden from `/music` until karaoke was included, and were passed
  over when a song's page chose its large picture. They are now in the lists and counts, and the page
  can choose them: 「アイドル」 was first posted as a Short, and now shows the earliest full cover by the
  same person. A live version of an original no longer comes before the song itself. Karaoke streams
  are still left out by default.

## [1.35.0] - 2026-12-29

### Added

- **`repair-phantom-mates.ts`** looks for people stored as participants only because their links are in
  a video's description (#336). It writes only when asked to, from a list a person has read, and can
  be undone.

### Changed

- **Every page loads the same way** (#618). Inside the site, the page you leave stays, dimmed, until
  the next one is ready, also after a search, a filter or Back. The grey boxes shown before a page
  are gone: a first visit shows the header and empty space, and talent and pair pages no longer jump
  when they appear. Another spelling of a song in an address is now a real 308 to the song's page.
- **A song's page shows one large picture** (#616): the music video of an original, or for a song
  with only covers the video of whoever posted it first. Before, Shorts came first, and a song with
  many videos had a wall of pictures. The backdrop, the button and the summary are about the same
  video, and the song a search finds shows it too. The home page is as before.

## [1.34.0] - 2026-12-28

### Added

- **The way to the lives from talents and songs** (#505). A talent's page lists every live to come
  and their five latest, and a song's page the lives it was sung at, who sang it, and whether it
  was in a medley. In the setlists, the songs in a medley link to their own pages, when they have one.
- **A sentence where there is no data yet** (#529). Sections of talent pages, tags, the home page
  and the collab map keep their heading and say so, instead of leaving a gap or going away.
- **`find-wrong-hosts.ts`** looks for stored videos under the wrong talent. It only reads.

### Changed

- **Failures are easy to see** (#528): "Load more" and copying a link show a red band with an icon.
  The page that says a page can't be shown has the same colours, and "Try again" now
  fetches the data again. `global-error.tsx` covers a failure of the shared layout too.
- **Japanese counts say 「配信・動画」** (#555) where uploaded covers, music videos and Shorts are
  counted too, with a note next to the charts and totals. The numbers are the same.
- **A video is stored under the talent whose channel posted it** (#583), also when another
  channel's feed lists it. Videos from channels outside the roster are no longer saved.
- **Links to a show of a live have its name** (#596), such as `?show=seoul`. Old numbers still work.

### Fixed

- With a talent chosen, the list of lives has a tour on the days and in the cities they joined, like
  the calendar and their own page (#606).
- Going back to a page puts it where it was, not at the section in its address (#596).
- Setlists don't link 初恋, コトノハ or オレンジ to a page that is about another song or mixes two (#596).
- hololive 2nd fes. has the day of each stage (#505).
- The ring on the × that clears a filter is in the middle of it, in its place (#612).
- AZKi 8th LiVE has its venue: it was online only (#611).

## [1.33.0] - 2026-12-27

### Changed

- **Fuwawa and Mococo aren't each other's collab partner** (#541). They share one channel, so their
  intros and lists name the next talent instead, and so does the collab map with either in the
  middle. A short note on their pages and by the map says why. The counts for other talents, the
  two's own page and the whole site stay as they were.
- **A line break after the first sentence of a talent's intro** (#540).
- **The README is short again** (#552): what the site is, how to start and where to read more.
  The details are in `docs/DEVELOPMENT.md`, `docs/PAGES.md`, `docs/ROSTER_SYNC.md` and
  `docs/DATA_OPERATIONS.md`. `npm test` checks its size and the links in `docs/`.

## [1.32.0] - 2026-12-27

### Added

- **Setlists for almost every past live** (#506). Of 72 past lives, 61 now have the whole setlist
  and 7 the songs we could confirm. The performers and venues of hololive 2nd fes. and Bloom, are
  filled in, and the guests missing from 29 lives, with the songs they sang.
- **Jumps inside a page scroll smoothly** (#548). With "reduce motion" on, they stay instant.

### Changed

- **Milestones** (#538, #542, #546): 100K, 500K and 1M views, then every 1M up to 10M, every 10M
  up to 100M, and every 50M after that, defined in one place (`view-milestones.ts`). "Almost
  there" on Activity starts at 1M. View counts are rounded down, so nothing looks reached early,
  and Japanese counts from 1億 show two decimals.
- **Square controls** (#520, #522, #525): the sort label is an icon, chosen filters use the accent
  colour and a check mark, and every clear or remove button is the same, larger ×.
- **The avatar you press on the collab map** gets a dark veil and a ring while the next page
  loads (#524).
- **Every icon comes from `Icon`** (#526), and Storybook groups its list by use.
- **Wording** (#531): the Japanese texts say one thing one way, and tests keep the rules. The
  descriptions for search engines use the same words as the pages.
- Vercel deploys only `main` automatically (#590).

### Fixed

- List text no longer shows through the bar that sticks to the top of a talent page (#530).
- A link to a section of a talent page lands on it on the first visit too (#584).
- Short links have their text in the middle of the focus box (#521).
- Setlists don't link songs that share one song page with a different song: IRyS's "TwiLight" and
  Towa's "Twilight", AZKi's "ERROR" and Towa's "-ERROR".
- "Almost there" leaves out saved estimates for a milestone that is no longer the next one, and
  makes none for a video whose view count is hidden now.
- Progress bars towards a milestone are full only when it is reached.

## [1.31.0] - 2026-12-27

### Added

- **Videos on Fuwawa and Mococo's shared channel count for both** (#532, #536, #544). A video
  is stored as both of them, or as a solo when a hand-kept list or a clear mark in the title
  says so (`src/data/shared-channel.ts`). Both talent and song pages show it as their own, and
  so do the nightly rollups. Totals for branches, tags, songs and the whole site still count
  it once. A short note says so on the page.
- **`repair-shared-channel.ts`** corrects the videos already stored. It only previews unless it
  is given a reviewed plan file, and it can be undone.

### Changed

- **Security headers on every response** (#562, #569): no sniffing, no framing, a short
  referrer for other sites, unused browser features off, and a CSP for framing, the base
  address, plugins and forms. `/storybook` may be framed by the site itself.
- **Song and milestone share images are kept by the CDN** for a day (#561, #564), and only
  briefly or not at all when a font was missing. A picture that can't be drawn is a 500, not a
  broken 200.
- `refresh-analytics.ts` deletes Fuwawa's or Mococo's milestones that no longer apply, because
  a video can move from one to the other. It deletes nobody else's, and nothing on a day when
  view counts couldn't be read.

### Fixed

- Milestone share images with some unknown `kind` values now draw the default look (#561,
  #564).

### Removed

- The unused talent update code in `src/db/actions.ts` (#560, #563). The roster is updated by
  `src/scripts/sync-roster.ts`.

## [1.30.1] - 2026-12-27

### Changed

- **Next.js 16.2.7 → 16.5.3** (#577, #578), with `sharp` 0.35.6, Storybook 10.6.11 and Vitest
  4.1.10. Pages look and behave as before. No migration.

### Fixed

- **Unknown pages still have their text in the HTML with the new Next.js** (#577, #578). Pages
  call `notFound()` in `generateMetadata` and render the not-found page themselves, so the
  message shows before any JavaScript runs. The status stays 404.

## [1.30.0] - 2026-12-27

### Added

- **Pages for solo lives, festivals, group shows and tours** (#501, #502, #503, #504, #507,
  #508, #509). `/lives` lists 79 of them by year and filters by kind (`?kind=`) and
  performer (`?talent=`). Each has a page with its dates, venue, guests, official site,
  performers, setlist and the sources we checked; choosing a performer keeps only their
  songs, and a song links to its page when there is one. The data is kept by hand in
  `src/data/lives.ts` and `live-setlists.ts`: no migration, no YouTube API. 「ライブ」 is in
  the header, the sitemap and `llms.txt`.
- **Upcoming lives** (#511, #513). They head the list, nearest first, and move to their
  year the day after they end (Japan time).
- **Each city's date on tour pages** (#510, #514), with the guests who appeared only there.
- **A calendar view of the lives** (#512, #515). `/lives?view=calendar` shows a year at a
  time, with each day in its performer's colour.
- **A weekly job asks for setlist checks** (#533, #539). `setlist-check.yml` runs on Mondays
  at 10:23 (Japan time). When a live that ended on or after 2026-11-23 has no setlist and
  no `none` record, it opens one Issue asking a person to look: when the official page has
  a report, after 7 days when there is no such page, or 35 days after the last day at the
  latest. It opens at most 5 per run and never changes what the site shows.

### Changed

- **A past live says "couldn't confirm the setlist" only when someone looked** (#533, #537).
  `live-setlists.ts` can hold a `none` record with the day of the check (35 days or more
  after the last day) and the pages looked at. Every other past live without a setlist
  says 「セットリストはまだ確認できていません。」, however long ago it was. No live has a
  record yet.
- **Clearer Japanese wording** (#523, #535). For example 「いま、」 became 「現在、」, 「出ます」
  became 「表示されます」, and texts name the talent instead of 「この人」. English is unchanged.
- **Storybook and the tests match today's pages** (#516, #517). Components, variants, icons
  and functions that no page used are gone. Nothing changes on the site.

### Fixed

- **The contents links on talent pages sit in the middle of their focus frame** (#518, #519).

### Removed

- **Old operator logs and id lists in the top folder** (#550, #551). Git history keeps them.

## [1.29.1] - 2026-12-15

### Fixed

- **The loading bar shows on every page, until the content is in** (#497, #498). With
  Cache Components a click commits the new page at once with its skeletons, so the bar
  ended before it ever showed on the music, talents and talent pages. It now goes on
  until no skeleton (`data-loading-placeholder`) is left in the page shown; earlier pages
  that Next keeps hidden don't count. `<main>` dims only until the new page commits. A
  test fails when a page's Suspense fallback lacks the marker.

## [1.29.0] - 2026-12-13

### Added

- **Pages show that a click registered** (#490, #493). After 100 ms a thin bar runs along
  the top of the page in the accent colour (the talent's colour on talent pages), and the
  pressed tab, branch chip or picker アバター shows a small spinner while the main content
  dims. The bar ends when a different page commits, so redirects, back/forward and
  equivalent URLs (`?q=a+b` vs `?q=a%20b`) all clear it; with reduced motion it stays still.

### Changed

- **The collab view starts with nobody in the middle** (#491, #494). Instead of the
  whole-roster graph, the view shows the same rings as a chosen talent's map with an empty
  dashed centre 「誰を中心にしますか」 and up to 8 people who collaborated most in the last
  30 days, placed in roster order with no counts (no ranking, OOUI_MODEL §6.1). The 30
  days end at the latest ingested stream, and scheduled streams are left out. The picker
  sits beside the map on PC and below it on phones; 「全員の図で見る」 became 「選び直す」.
  `CollaborationGraph`, `CollabBranch` and `layout.ts` are gone.
- **The collab view reads nightly snapshots** (#490, #492). `refresh-analytics.ts` writes
  `collab_share`, `collab_egos` and `collab_suggestions` to `analytics_snapshots` in one
  transaction; the page falls back to building them from all streams when a row is
  missing, from an older version, malformed or the roster changed. No migration. The page
  stays slow until the first nightly analytics run after this release.

## [1.28.0] - 2026-12-12

### Added

- **Released Issues close themselves** (#464). Publishing a GitHub Release runs a
  workflow that closes the open Issues named by `Closes #n` (and the other closing
  keywords) in the PRs the release ships, with a comment linking the PR and the
  release. GitHub does not do this for PRs merged into `develop`.
- **Variant tag URLs redirect to the canonical tag** (#383, #484). `/tags/テトリス99`,
  `/tags/minecraft` and the other spellings in the tag alias map return a 308 to the
  canonical tag (query kept), and the tag page's canonical link uses it.

### Changed

- **Numbers are written the same way everywhere** (#378, #457, #481). Counts use the shared
  `formatCount` (separators below 1万/10K, then 万・億 or K/M), durations the shared
  `formatDuration` (ja 「1時間15分」, en `1h 15m`); `formatMinutes` and the local 万/億
  helpers are gone. The branch page's three totals stack below `lg` like the member cards,
  so 「159,816時間」 fits at 320px.
- **Jobs mark caches stale instead of expiring them** (#310, #482). `revalidateTag` after
  ingest and analytics uses `'max'`: the first visit to each page after a job gets the
  previous page and starts the refresh; the next visit is fresh. Smoke checks after a job
  load each page twice (WORKFLOW_RULES §3.6). `resolveSongHub` and `getTalentMusicData`
  run once per request (React `cache()`, #438).
- **「盛り上がった動画」 compares against a calmer baseline** (#381, #484). The first 7 days
  after publishing are left out of the baseline and the candidates, the floor is 5
  comments/day, a moment needs 25/day, and the ratio stops at 100×. Stored ratios update
  on the next analytics run.
- **Game and topic tags fold their spellings** (#383, #484): テトリス99 → Tetris 99 and
  Corpse Party (2021) → Corpse Party at ingest; pages and nightly counts fold existing rows
  through the alias map without rewriting them.
- **Dates and years follow Japan time** (#309, #474) on talent pages, the heatmap and the
  `/tags` trends (the trends snapshot switches on the next nightly run).
- **README is in Japanese** (#351, #466); the metrics quota numbers match a real sweep
  (1,939 units, about 3,878 a day, #363). The docs say ingest has run on AWS every 2 hours
  since 2026-12-04 (#322, #463).

### Fixed

- **YouTube 429s honour Retry-After** (#326, #468, #471). A quota error stops the sweep for
  every worker sharing it; a short rate limit waits as told. The metrics sweep is shared
  code (`_metrics-sweep.ts`).
- **Catch-up (`seed-historical`) quarantines unusable Gemini answers and fails visibly**
  (#324, #376, #472): failure markers, a check before trusting an answer, exit 1 on any
  abort, and no new extraction while a check or marker write is pending.
- **A `%` in a song name no longer breaks its page** (#352, #469). Song URLs encode `%` as
  `~25`; the old `%25` form 308s to it.
- **Song search and the song page agree on the first post** (#313, #358, #470); SongStage
  story keys are unique (#374).
- **English singulars, the Replay font and leftover emoji/colours** (#362, #380, #473);
  hosted watch-party and members-only tags no longer show as games.
- **Gemini repair runs stop at `--max-calls`**, take the model from the env file, and
  compare music guard tags without case (#356, #476).
- **`ask.sh` patches hold only the AI's changes** (#311, #477, #485, #486); INCLUDE refuses
  `.git`/`.env*` in any letter case and links on the copied path.
- **PC heatmap hour labels sit over their columns** (#450, #478).
- **The info tooltip stays on screen on phones**, pinch-zoom included (#361, #479).
- **Collab map names no longer touch アバター at 320px** (#422, #480).
- **Leaving a talent page before it hydrates no longer leaves its colour behind** (#305, #487).
- **A talent's growth counts a day only when the sweep finished and read their videos**
  (#412, #415). The metrics sweep now records each run in a log (an `analytics_snapshots`
  row, `metrics_sweeps`; no migration): whether it reached every video, and the talents
  whose videos it could not read. A day on which the sweep stopped partway is no longer a
  point of the growth series (its readings count on the next measured day), and a week in
  which a talent's videos could not be read is 記録なし instead of 0. Days before the log
  starts keep the old rule, from the channel history instead of a scan of the video
  history. The per-talent history read is three index range scans per video instead of
  two window functions over the whole history.
- **Music rising boards no longer count a video's old views as growth** (#411, #364). A
  version first seen partway through the 7- or 30-day series (ingested late, or its earlier
  rows outside the job's 35-day scan) added its whole view count to the song's gain. The
  boards now use the talent growth's corrections (#393): publish times and the days the
  sweep ran (the site-wide days, not a talent's own; from the run log, #412).
  Every song's windows end on the sweep's latest day, so a song no longer read shows no
  gain instead of an old one. The history read keeps every row of its 35 days (no per-video
  cap) and each video's last row from the 90 days before, both counted back from the sweep's
  last measurement rather than from the job's run, and ignores rows written after that
  measurement. A version published inside the window counts every view it has when the
  song has an older version; a song's only version counts from its first reading.

### Removed

- The nightly analytics job no longer builds `talent_terms`, and `copy-local-to-prod.ts`
  no longer copies it: no page has read it since the word cloud was removed (#388). The
  title-term code (`src/scripts/_terms.ts` and its tests) is gone. The table itself stays
  and can be dropped in a later release, expand → contract (#394).

## [1.27.0] - 2026-12-12

### Added

- **Site footer with the unofficial-site note** (#445, #458). Every page (ja/en) ends
  with a server-rendered footer: the logo, the note that HoloSphere is an unofficial fan
  site not affiliated with COVER Corporation or hololive production, links and the
  language switch. The JSON-LD and llms.txt wording match it.
- **Summary sentences under the heading** (#445, #458) on talent, song, talent-music,
  pair, branch and home pages, built from the same values the page shows (shares
  compared as displayed, a 15% floor, 「いちばん」 only when strictly largest). Talents
  whose streaming ended get neutral wording that fits both 卒業 and 配信活動終了.
- **Web manifest** (#454, #456): `display: "browser"`, 192/512/maskable icons.

### Changed

- **OG song and milestone cards use a bundled Noto Sans JP** (#454, #456) instead of
  fetching Google Fonts on each request.
- **Song hub resolves the song once before streaming** (#454, #456), so an unknown song
  is a real 404; the sitemap now lists karaoke-only talents' music pages; the proxy
  lets `llms.txt`, the manifest and the new icons through.

### Fixed

- **Pages rendered twice / hidden without JavaScript** (#459, #460). React Fizz outlined
  completed boundaries once a prerendered shell passed 12,800 bytes, and Next's PPR
  resume reused their `S:n` ids. A `postinstall`/`prebuild` script
  (`scripts/patch-next-chunk-size.mjs`) raises the default `progressiveChunkSize` in
  Next's app-page runtimes to 1 MiB and fails loudly if the pattern is not found; an e2e
  guard checks for duplicate ids and the no-JS nav.

## [1.26.0] - 2026-12-05

### Added

- **Per-song growth and the next milestone** (#432, #452). A nightly rollup,
  `music_video_gains` (migration 0022), stores each music video's view gain over the
  last 7 days. Talent pages show it on each song card with "to the next milestone",
  and add a 「もうすぐ大台」 list. The talent music page gains a 「この7日」 column and
  a 「この7日で伸びた順」 sort. Until the first nightly run fills the table, every gain
  shows "—".
- **New songs on the home page** (#432, #452). On phones they sit above
  「多くの人が歌った曲」.
- **New logo, favicon and share card** (#439, #446). Logo B, a waveform sphere. The
  header shows only the mark below 360px. The default share card is drawn in the page's
  language with a bundled subset font, renamed "HoloSphere Card Sans" per the OFL, so
  it never fetches fonts.
- **Pair pages from the collab map** (#430, #448). The map's counts and list link to
  the pair page. The pair page groups the same event's views into one row, and adds
  yearly bars, the first collab, the most-watched event, sorting, a channel filter,
  pages of 30 and a Shorts band.
- **Viewer's own time on the English site** (#431, #449). Next to JST, `/en` shows
  the viewer's local time for the weekly celebrations, the stream-time heatmap and a
  talent's next celebration. JST viewers and readers without JavaScript see the
  old layout.
- **A way into a new talent's songs** (#427, #451). The music entry fits what the
  talent has (songs, Shorts only or karaoke only), and karaoke-only talents get an
  in-page karaoke section. A "—" growth value now says why. A unit or generation
  links to `/talents?group=…`, and talents within a year of debut list their
  unit-mates.

- **Structured data on every page** (#440, #441). Every page has the site as an
  unofficial publisher and its song search. Talent pages describe the person (their
  branch and channel), song pages the song and each video listed (with the views its
  card shows), branch pages their members, and the song list the songs on that page.
  Every page has its breadcrumb trail. All of it is built from what the page shows.
  A talent who graduated has no branch in it.
- **`/llms.txt`** (#441): what the site is, that it is unofficial, where the data
  comes from, what the numbers mean (a collab is an event, not a video) and how
  fresh they are, with links to the main sections.
- **Full-name talent addresses redirect** (#425). `/talents/usada-pekora` (and its
  `/music` and `/with/…` pages) answers with a 308 to `/talents/pekora`, for the 16
  talents whose id is short, from a hand-checked map in `next.config.ts`.

### Changed

- **A talent's music page, redesigned** (#428, #447). Every video sits in exactly one
  tab (songs, karaoke, dance or Shorts), so the header, tabs, yearly counts and the
  talent page agree. It now includes karaoke-only (`singing_stream`) videos, and "show
  more" loads 96 rows at a time from `/{lang}/talents/[id]/music/rows`.
- **Collabs count events, not videos** (#426, #436). Two views of the same event (on
  different channels, overlapping and starting close together) count once. Shorts
  are counted apart. The branch matrix waits for the next nightly recount.
- **Roster counts** (#429, #433). Tabs, headings and branch pages count active
  talents. Branch pages list graduated talents in their own section.
- **One affiliation format, and English sentences that no longer run together**
  (#431, #435, #434). For example "JP Gen 3", "ID Gen 3" or 「JP 3期生」. A Storybook
  check fails on joined sentences.
- **The talents note reads more clearly** (#442, #443).
- **robots.txt: AI search crawlers may read the site; AI training crawlers may not**
  (#441, the owner's choice). OAI-SearchBot, ChatGPT-User, PerplexityBot,
  Perplexity-User, Claude-SearchBot and Claude-User follow the same rules as everyone
  else. GPTBot, ClaudeBot, Google-Extended, CCBot, Applebot-Extended,
  meta-externalagent and Bytespider are turned away. Google Search and AI Overviews
  are not affected. The share cards (`/api/og/`) are now open to crawlers.
- **The pair page's heading reads "A and B" as text** (#440): real spaces around
  "and" / 「と」, so a copy, a screen reader or a crawler doesn't get "AandB". The
  gap looks the same within a few pixels.

- **The sitemap lists the music pages** (#440): `/music`, `/music/songs`, every
  song in today's catalog (the songs whose page exists now), and the music page of
  every talent on a music video. Home, `/music` and `/music/songs` are dated by the
  nightly song rollup. The other pages have no date, because nothing records when
  each of them changed.
- **Every page has its own `og:url`, and the default share card has alt text in the
  page's language** (#440). The default card is named in one place,
  `src/seo/share-image.ts`, for the new card (#439).
- **Descriptions match the pages** (#440). The home page's no longer mentions the
  orbit map, a talent's lists what the page shows, a talent's music page gives the
  same cover and original counts as its header, and a tag's names the talents.

### Fixed

- **An unknown id on a dynamic page returned 200, not 404** (#284). Song hubs,
  talent pages, a talent's music, a pair of talents and branches showed the
  not-found page, but with a 200, because `notFound()` ran under `<Suspense>`
  (or a `loading.tsx`) after the response had started. Each page now checks the
  id on a cached read before it streams. To be allowed to, each returns one
  sample from `generateStaticParams` (one talent, not the roster; a placeholder
  key for songs). `/music`'s `loading.tsx` moved into a `(catalog)` route group
  so it no longer wraps the song hubs. Unused tags still show their empty view
  with a 200, by design.

## [1.25.0] - 2026-12-04

**The talent page's コラボ and アクティビティ views move to the new design (#417).** Both
were rebuilt from approved wireframes and hi-fi designs. Both read only the database.

### Changed

- **コラボ (#418)**
  - Pick a talent from the avatar picker and you see a map centred on that person. The partners they streamed with most sit closest, with lines in each partner's colour and a glow in the centre talent's colour. Next to the map is a list of their partners.
  - Click a partner on the map to centre the map on them.
  - With no one picked, the whole-roster graph shows, and the JP/EN/ID tabs filter it.
  - The branch matrix is now a plain table by year in Japan time, with its snapshot date (集計日).
  - A new chart shows what share of each year's streams were collabs.
  - The stream timeline is gone.
  - The picker's 「すべてを出す」 also works without JavaScript (`?all=1`).
- **アクティビティ (#419)**
  - One column you read from top to bottom: this week's celebrations (in Japan time), videos rising now, videos close to their next milestone, total daily views, and when streams start.
  - The rising videos come in two tabs, 「いつもより伸びている」 and 「昔の動画がまた伸びている」.
  - The milestone estimate counts from the latest reading and says 「あと○日以内」 when the video could pass the milestone any day now.
  - The daily views chart is spaced by real dates, so gaps show where no data was recorded. It shows no % change when the two readings it would compare weren't both complete sweeps.
  - The heatmap can be used with the keyboard: one tab stop, and the arrow keys move between squares.
  - The stream-time ranking for all talents shows only when opened.

### Fixed

- **The branch matrix's years are counted in Japan time everywhere**, including the nightly
  fold, so a stream on New Year's Eve (UTC) lands in the same year as in the share chart.
  Production shows the new years after the first nightly analytics run after this release.
- The nightly job keeps 15 fandom-pulse points (was 14), so a week-ago comparison has its
  matching half-day reading. The comparison appears once that run has written 15 points.
- **The celebration calendar's "today" is the Japan date**, not UTC.

### Known limits

- In the collab map on 320px phones, when partners have nearly equal counts, their names can touch the neighbouring avatars (#422).

## [1.24.0] - 2026-12-04

**Two talents' shared streams get their own page (#400), and weekly view gains no longer
count late-read old videos (#393).** Gemini's model change (#349) is finished.

### Added

- **`/talents/[a]/with/[b]` — the streams two talents were both in (#400).** Their
  avatars and names in their own colours over a gradient of both talents' page colours,
  how many streams they shared (the same count as the talent page's collaborators), the
  streams per year, and the list, newest first, 30 at a time, filterable by whose
  channel it was. The person whose page you came from comes first; both URL orders
  show the page, and the canonical URL is the one with the ids sorted. Each row's
  「〇〇の配信」 is in that host's colour. With no shared streams, the page says so for
  the imported videos and shows how far the import has reached. The talent page's
  collaborators section now links here (the summary column still opens each person's
  page). Reads only the database.

### Changed

- **Gemini's answers are capped at 1,024 tokens** (`maxOutputTokens`, #349), so one
  answer's output (thinking included) can't cost more than about $0.003; input is billed
  separately. In the owner-approved check on
  `gemini-3.5-flash-lite` (36 invented videos, including the answer-check video), every
  answer was usable, the longest was 64 tokens, thinking used none, and the run cost
  $0.03 (about $0.83 for 1,000 prompts). Participants matched 28 of 31 judged cases,
  the same as before the model change. This finishes #349. #393 is in this release too; incremental ingest's
  AWS test run still needs the owner's approval.

### Fixed

- **Weekly view gains no longer count an old video's lifetime views when it is first
  read partway through the window** (#393). A video's first reading now stands for the
  days back to when it went up, so an old video adds nothing and a new one counts from
  its publish day. Days the metrics sweep ran but nothing changed are measured days, so
  a quiet talent no longer shows 記録なし; days the sweep didn't run (2026-10-25 → 11-29)
  still do. 「再生数は…に更新」 now uses when the talent's videos were last measured.
  The history read keeps every reading of the last 120 days, so the per-video row cap
  can't drop in-window gains. A read-only comparison on production (6 talents) changed
  only what it should: e.g. one week for Calliope lost about 180,000 views from a
  late-read video. The new numbers appear after the next nightly analytics run. Known
  limits: a sweep that stopped partway looks like a full one (#412), and the music
  rising boards still count late-read videos (#411). A late-read video's baseline is its
  earliest reading, so the gain between its first two readings on its first day still
  counts, and a talent with a single reading stores no gain (`viewsGained: null`), not 0.

## [1.23.0] - 2026-12-03

**The talent page is rebuilt in the new design (#384).** The boxed cards are gone. The
page now reads top to bottom: songs, views, videos that took off, recent videos, the
mix of videos, games and collaborators, with a sticky table of contents and, on wide
screens, a summary column. Japanese pages now write generations as 「0期生」.

No migrations, no infrastructure changes, and no change to the scheduled jobs.
Incremental ingest must still not run, not even as a test: #349 isn't finished, and
#393 must land first.

### Added

- **Table of contents, summary column and next celebration** (#385): the contents
  stick to the top of the window; wide screens get a column with the avatar, numbers,
  top five collaborators and the dates videos and views were last updated. The hero
  says when the next birthday or debut anniversary is, counted from today in Japan.
- **Views** (#386): views gained over the last 90 days, a bar for each week and the
  five most viewed videos. Weeks without readings are drawn dotted, not as a surge
  (#395). The views are counted from the recorded daily totals; readings were missing
  from 2026-10-26 to 2026-11-28.
- **Videos that took off** (#387): days when a video's comments jumped, and records,
  in one list with filters. Records can be shared, and a link with `#moments` now
  scrolls to the list once it has loaded (#398).
- **Collaborators** with avatars, and games and topics as links (#388).
- **A talent with no videos yet** gets a page that says so, with their YouTube channel
  and the other members of their unit or generation (#385).

### Changed

- Japanese pages write generations as 「0期生」…「5期生」, 「ゲーマーズ」 and
  「ID 1期生」…; unit names and English pages are unchanged (#399).
- Recent videos are a grid of thumbnails with Japanese category names (#388).
- The sticky table of contents reaches the edges of wide screens (#398).

### Removed

- From the talent page: the four stat boxes, the celebration calendar, Resonance
  Replay, the Trophy Case, the growth chart (and the `recharts` dependency), the
  devotion meter, the content-mix bar, the word cloud and the stacked activity chart.
  The nightly job still writes `talent_terms` (#394).

## [1.22.0] - 2026-12-02

**The new unit アソビ★まわり隊！ and its four talents are in the roster, talent pages
show the official penlight colour, and every talent's colour is now the official
lighter one (淡).** People who debuted on the same day follow the roster file's order,
and Storybook uses the site's font and colours. Gemini's model is named in the code,
and unusable answers are handled better, but incremental ingest is still off.

**Migration 0021 is needed:** it adds `asobimawaritai` to the `generation` enum. Apply
it to production before the release PR is merged. **The four new talents are added to
production only after this version is live and nothing uses the old code.** Colours
(and `name_jp`) change in production only when the operator runs `sync-roster.ts`,
best just before merging. See "Updating talents in the database" in the README.

Incremental ingest must still not run, not even as a test: #349 isn't finished.
Wrong participants (#336) aren't fixed in this release. The docs now say that metrics
and analytics run on AWS (since 2026-12-02), with their GitHub workflows turned off.

### Added

- **The roster has the new unit アソビ★まわり隊！ (ASOBI★MAWARI-TAI! in English) and its
  four talents: 熱千めら, 宙科そぴあ, 鈴鳴つづり and 百灯キョーコ** (#331). The unit is
  in JP, after FLOW GLOW. Each language shows its official name. Like everyone, the
  four are in order of their debut, then the roster file (#371). Their cards have pictures
  (#369), chosen as in `docs/UI_SPEC.md` §1.2. They have no entry in the official
  penlight lists. On narrow screens, the unit's name now stays inside its card or row.
  **Their videos won't appear automatically while ingestion is off.** Migration 0021
  adds the generation `asobimawaritai` to the `generation` enum. It must be applied
  before the release PR is merged. **The four must be added to production only once
  this version is live and nothing uses the old code.** v1.21.0's pages show the error
  page with them in the database, and it can't be built. To roll back, remove them
  first. See "Updating talents in the database" in the README. Once they're in the
  database, Gemini's list of known talents in extraction prompts includes them too.
- **`src/scripts/sync-roster.ts` compares the roster with a database's talents, and
  writes only what the operator chooses** (#365). By default it only reads. `--apply`
  needs the chosen columns or new talents, and the ID of the plan from the dry run. If
  anything that would be written has changed, it writes nothing. It prints undo SQL,
  which won't delete a new talent that other tables point at. It never deletes talents
  itself. See "Updating talents in the database" in the README. The other operator
  scripts that read their database URL the same way now also stop if a `#` without a
  space before it cut off an unquoted URL in the env file.
- **Talent pages show the official penlight colour** (#366), as text below the debut,
  with the fes. it is from: for example, "Official penlight: Pink (hololive 7th fes.)".
  It's from the newest of the official 5th–7th fes. lists that has that person, so it
  may not be their current colour. It covers 72 talents. The other six in the roster
  (桐生ココ, 九十九佐命 and the four new talents of #331) aren't in these lists, so their
  pages have no such line. The
  Japanese colour names are our own translations. There are no migrations. How to
  update the data after a fes. is in `docs/UI_SPEC.md` §1.3.

### Changed

- **People who debuted on the same day are now in the order of the roster file**
  (`src/data/hololive.ts`), instead of by English name or ID (#371). For example,
  鈴鳴つづり now comes before 百灯キョーコ. `/talents`, branch pages, the talents in a
  music search, tag pages and the list of talents in the collaboration graph's settings
  all use this rule. Generations and debut dates are still in the same order, and the
  graph itself and the rankings don't change. People who aren't in the file come last on
  their debut day, by ID. On 2026-12-02, the file matched the official list for everyone
  in the same generation with the same debut day who could be compared. Some can't be,
  such as people who have graduated, because the list shows them separately. They are in
  the file's order too. The order changes with the release. There are no database
  changes or migrations.
- **Every talent's colour in the roster is now the lighter one (淡) in the official
  site's design, as recorded by the unofficial wiki** (#365). This changes 47 of the 74
  talents who were in the roster before #331, and
  Fuwawa and Mococo now have different colours. Stories and tests that copied the old
  colours are updated, and real talents in stories now have their roster colours.
  **The site shows the database's colours, so production doesn't change until
  the operator runs `sync-roster.ts` there.** It's best to run it just before merging the
  release PR. Otherwise, pages can show the old colours for a while, as the README
  explains. There are no migrations.
- **The default Gemini model is now `gemini-3.5-flash-lite`** (#349), named in the code
  instead of relying on Google's redirect from `gemini-2.5-flash`. Requests no longer
  send `temperature`, which this model ignores and later models will reject. The
  prompt hasn't changed. A blank `GEMINI_MODEL` now means the default model.
  **This doesn't finish #349, and incremental ingest must still not run, not even as a
  test.** The real check, the production `GEMINI_MODEL` check and the cost estimate
  still have to be done.
- **Storybook now uses the site's font, and its stories use the site's background and
  text colour** (#359). Stories no longer set their own page background, apart from one
  that tests a talent's theme. New stories cover states that had none, and some phone
  layouts and mixed-language text in stories are fixed. The story tests don't need
  Google Fonts, but Storybook itself and `build-storybook` now fetch the font from
  Google. The workflow rules now say that every UI update and its Storybook update go
  in the same PR. The site itself hasn't changed.

### Fixed

- **Talent pages without videos no longer tell people to wait for data** (#369). They
  only say that no hosted streams are recorded yet. The empty list of recent videos
  has the same fix.
- **Gemini answers that are unfinished, or whose lists are missing or have no
  non-blank text, are now rejected** (#349). "Unfinished" means the finish reason
  isn't `STOP`. This doesn't catch every bad answer: for example, IDs that aren't
  on the roster are still dropped, so a collab can still be saved as solo. Spaces
  around IDs and tags are now removed, so a padded ID on the roster is kept, and
  padded music tags go through the existing checks. Rejected answers with text count
  as Gemini errors and, with the #355 change below, toward quarantine. **The #355 fix
  must be live before the ingest schedule is turned on**. The test run still waits for
  #349 and, once `main` has the #355 script, for the site with #355 to be live.
  If Gemini blocked the answer, any text in it is ignored. It's retried like other
  blocked answers, and counts toward quarantine if every try is blocked. Empty answers are handled as before. Answers split into several
  parts are joined, and the model's thoughts are never read as the answer.
- **Unusable Gemini answers now count toward the 5-failure quarantine, and failed
  videos are only retried after a check** (#355). The poll endpoint sends Gemini a
  fixed, invented video before such a retry, and after a blocked, empty or unusable
  answer. If that check fails, or a failure can't be saved, it stops and leaves the
  other videos for later. Videos without a failure marker go first. The AWS job fails if
  a check fails, or if 2 or more videos fail in Gemini and none is saved or `invalid`.
  **The new script fails with the old site, so the job must stay off, including test
  runs, until the new site is live.** Checks cost extra, with no total limit during an
  outage. Some failures don't count and have no try limit, partial outages can still
  quarantine good videos, and videos can drop out of the RSS feed. There are no
  migrations. **This doesn't allow ingest to run, not even as a test.** See
  `docs/AWS_SCHEDULED_JOBS.md`.

## [1.21.0] - 2026-12-01

**The talent and tag pages match the new design, and known spellings of a song are
grouped together.** Vercel functions move to Singapore, close to the database.
The scheduled jobs can move to AWS, but nothing has been deployed there. There are
no migrations.

Incremental ingest is still off. It must not run, not even as a test, until the
Gemini model change (#349) is done: from 2026-12-01, Google sends requests for the
code's default model, `gemini-2.5-flash`, to `gemini-3.5-flash-lite`. Wrong
participants (#336) aren't fixed in this release.

**If you need to roll back to v1.20.1 after the nightly analytics job has run**, put
both the site **and** `main` back on v1.20.1's code, then run that version's analytics
once (it writes to the production database, so it needs the operator's approval).
Rolling back only the site can leave some song links returning 404 and some counts
that don't match. The job runs from `main`, so it would keep writing the new song keys.
Moving the functions out of `sin1` doesn't need a rollback.

### Added

- **The scheduled jobs can move from GitHub Actions to AWS, one at a time**
  (#322). This adds a CloudFormation template for EventBridge Scheduler and
  CodeBuild, with alerts for failed builds, jobs that can't start, and jobs that
  run at least daily but don't succeed in time. Nothing has been deployed, and
  every schedule is off by default. Metrics and analytics are approved, and so
  is incremental ingest, on AWS only, once the fixes for #308 and #323 are live and
  the Gemini model change (#349) is done.
  Catch-up and normalize tags are not. Each job's GitHub workflow is turned off,
  and its runs must finish, before its first test run on AWS.
  GitHub Actions still runs metrics and analytics, and the workflow files stay
  as a fallback. A second template, which only an administrator changes, has every
  IAM role, the logs, the dead-letter queue and the alerts. Its deploy role can
  only manage and check the jobs stack, and can't change IAM. It and the
  scheduler role can't use CodeBuild settings the jobs never need, such as
  privileged mode. There are no new users or keys. Anyone who can edit or start a build can still get that job's
  secrets, so the guide covers what to do if they leak.
  `docs/AWS_SCHEDULED_JOBS.md` is the operator's guide. `scripts/jobs/` has a
  version of incremental ingest that doesn't depend on GitHub. The workflow still
  has its own copy.

### Changed

- **A talent's page reads less from the database** (#289). To work out its profile and
  activity trends, it used to load most of the talent's own videos twice, along with
  titles and descriptions it didn't use. That step now reads each video once, without that
  text. What the page shows, how long it's cached and what refreshes it haven't changed.
  There is no migration.
- **Vercel functions now run in Singapore (`sin1`), close to the production database**
  (#341). This is set in `vercel.json`. It applies to everything that runs on the
  server, including `/api` and page regeneration, but not to pages served from the
  CDN's cache. Before, the repository didn't set a region. The effect will be measured after the release. There
  is no migration.
- **Scheduled YouTube fetching may now run on AWS as well as GitHub Actions**
  (#322), but never both for the same job. Pages still never fetch, and the
  quota, batching and no-Vercel-Cron rules haven't changed.
- **`/talents` now shows a picture of each talent** (#328): six in a row on a PC and
  three on a phone, with each name in that talent's colour. Every crop was checked
  by eye, and view counts never change them. The rules are in `docs/UI_SPEC.md`
  §1.2. Below 640px, the pictures use a smaller file. Debut dates, branch badges and
  music links are no longer on the cards.
- **`/talents` ends with a section for people who have graduated or ended their
  activities** (#338). It has the same cards and order as the rest, and search and
  the branch filter include it. Each person is in the list because of an official
  announcement, in `src/data/ended-activities.ts`. There is no migration.
- **DEV_IS is now part of JP** (#328). ReGLOSS and FLOW GLOW count as JP on every
  page, including the music filters, branch totals and "By branch" on song pages.
  `/branches/dev_is` redirects to `/branches/jp`, and `?branch=dev_is` means JP.
  The stored branch matrix on `/talents?view=activity` keeps its DEV_IS row until
  the next nightly run. There is no migration.
- **`/tags` is now a list of large links** (#329). Every tag leads to its page, with
  its response rate and number of streams. The chart below has five groups instead of
  ten categories, with the same totals. Lines separate the groups, and it fits a phone
  without scrolling sideways. The stored snapshot doesn't change.
- **A tag's page shows its newest videos as pictures** (#329): three large ones, then a
  grid. It shows up to 27 videos instead of 24, so the grid fills three or four
  columns. The talents come below in debut order, never by count: 20 at first, then the
  rest after a button. The heading counts everyone who hosted a stream, and a note
  says when the list leaves out hosts who aren't in the roster. It now links back to
  `/tags`.
- **The category chart is in Japanese and English, on talents' pages too** (#329).
  Keyboard, touch and screen-reader users can also get each point's numbers. Talents'
  pages keep the ten categories and their colours. Its buttons are larger, with a check
  mark on the selected one. Its numbers now match their grid lines, and an unknown
  airtime shows as "—" and a gap, never as 0. The table for screen readers says that
  airtime only counts streams of known length. Back links are now 44px high on every page.

### Fixed

- **Incremental ingest no longer succeeds on AWS when an RSS feed can't be read**
  (#325). Before, up to four channels could fail, and an error page counted as no
  new videos. Now one unreadable feed fails the job, after every channel has been
  tried. So does a run where no feed has any videos, even if some polls failed.
  One empty feed is fine, and so is a run with nothing new. The site tries each
  feed up to 3 times, for up to 5 seconds each and 15 seconds in total. Unlike the
  API calls, it also retries a 404 and an invalid feed. It checks
  each feed against six real ones. The namespaces must be the same, and the header
  can only have fields we know. It rejects malformed XML (such as a feed that's cut
  off, a repeated attribute or an unknown `&` entity), comments, CDATA, DOCTYPEs,
  other prefixes, renamed entries and other channels' feeds. Entries can have other
  fields, so it can't notice a video that's only there in a form we don't know.
  Video IDs only count inside entries, and each entry needs exactly one valid ID
  that matches its `<id>`. The header's own IDs decide whose feed it is, and must all
  agree. Without any, the entries decide, or a self link with exactly this channel's
  feed URL if there are none. The reading time grows in line with the feed's size.
  When a feed gets an HTTP error, the site asks for the response's body to be
  cancelled, but doesn't wait for that.
  `POST /api/ingestion/poll` now always says what happened to the feed (`feed`).
  The script needs that and `candidates`, so it fails with older versions of the
  site. Errors that already existed keep their text and status code. An invalid feed
  that YouTube sent with a 200 used to give a 200 from the route too. It now gives a
  502 with a new error text. There are no extra YouTube Data API calls. The GitHub
  workflow hasn't changed, so it doesn't check `feed` or `candidates`. But with the
  new site, invalid feeds also count toward its `MAX_HTTP_FAILED`, so it fails when
  five or more polls fail. **Incremental ingest's AWS schedule must stay off until this is
  live.** Its test run doesn't wait for #325, but it does wait for #308, #323 and #349.
- **Incremental ingest no longer succeeds on AWS when YouTube doesn't return the
  video details** (#323). `POST /api/ingestion/poll` now always returns
  `youtubeFailed`: how many new videos were in `videos.list` calls that failed, or
  that we stopped waiting for after about 30 seconds (body, retries and waits
  included). Deleted
  or private videos missing from a successful response don't count.
  `scripts/jobs/incremental-ingest.sh` fails if the count is 1 or more, or if it's
  missing. It also fails if even one poll response is lost, such as when Vercel
  ends the request, because the count is then unknown. Errors the route reports
  itself, such as an unregistered channel, keep their limit of five (RSS feeds
  don't, see #325). They now have a
  marker (`failedBefore`), with the same text and status. An HTTP error without it,
  such as a gateway's, counts as lost. There are no
  extra API calls. Which errors are retried hasn't changed: 5xx, network and
  parsing errors are, but 403 and 429 aren't. The GitHub workflow hasn't changed
  either, so it ignores the new count and still allows four failed polls.
  Catch-up, metrics and the single-video override have no new time limit.
- **The list on `/tags` leaves out tags known to be talents' names** (#335). `Anya` was
  in it, and all five of its streams were Anya Melfissa's. Full names in the roster are
  left out too, except `Roboco`, which is also a manga character. Other short names stay
  unless they've been reviewed (`src/data/talent-name-tags.ts`), because they can also be
  games, songs or characters. The next tags move up, and the note below the list says
  that names are left out. This doesn't wait for a nightly run. Tag pages, stored tags
  and the stored snapshot don't change. There is no migration.
- **A tag with a `%` in its name now has a working page** (#329). Its link used to
  answer 500. `tagPath` now writes `%` as `~25` and `~` as `~7E`. Other links don't
  change, and an old link with a plain `~` still works unless it contains exactly `~25`
  or `~7E`. Old links with `%25` still don't work: Next rejects many before the page
  runs.
- **Tags named `.` and `..` now have working pages** (#329). Their links used to lead
  to another page. They're now written as `~2E` and `~2E~2E`. An old link to a tag
  named exactly `~2E` or `~2E~2E` now opens one of them instead.
- **Known spellings of a song are now grouped as one song** (#308). Before, a
  song page redirected from an alternate spelling but left out videos tagged with
  it, and wasn't found when no video used the official name. Home, search, video
  cards, talents' music pages and the nightly `music_songs` and `music_rankings`
  now use the same rule (`src/domain/song/song-tags.ts`). A video or person counts
  once, and a known alternate spelling shows under the official name. A known
  spelling without a hyphen also matches with extra spaces (`Odo Rupu`). A song key
  can't tell a space from a hyphen, so `Odo-Rupu` matches too. A known spelling
  with a hyphen needs it, or a space, in the same place: `Kyu kurarin` matches
  `Kyu-kurarin`, but `Kyu-kura rin` doesn't. Unknown spellings are still separate
  songs.
- **A search on `/music` or a talent's music page now finds a song's videos
  whichever spelling they use** (#308). The video list and the filter counts now
  include every video of the songs that match. Typed text can match part of any
  spelling a song's videos use. If it's a known spelling, it also finds the song
  with that official name, but not songs whose names only contain it: `IDOL` finds
  アイドル, not 王道アイドル. Before, the song match included those too. Text with a
  hyphen at either end (`love-`) matches only whole song names. Titles, tags and
  names still match as typed, and the filters still apply.
- **The "Passed down" board on `/music` is now built from the music catalog**
  (#308). A song whose spellings were stored separately could be missing from the
  stored top rows. Candidates are still chosen by videos, then people, then
  key. But the database and the page can sort keys differently, so when songs are
  equal on the first two, a different one may be chosen.

`/music/songs` and Home's song total still come from `music_songs`, a nightly
snapshot. **New videos, under any spelling, aren't counted there until the next
run**, so those numbers can differ from the song pages, and a new song can be
missing. Rows that still have an old key are the exception. Until the next run,
they are replaced with the song page's numbers, and only then does `/music/songs`
read the catalog.

The rising boards are nightly too. If any of a song's stored rows is under an
alternate spelling, the song is left out until the next run, even if its gain was
right. Today's tags can't show which videos that gain covered. Until then, a song
stored only under its official name can still show a gain that is too high or too
low, and a song can be missing from the stored top rows. There is no migration.

## [1.20.1] - 2026-11-30

**Unknown URLs return 404 again.** There are no migrations.

### Fixed

- **Unknown URLs that skip the locale proxy return 404 again, not 500** (#316).
  v1.20.0 returned 500 for `/favicon.ico`, `/apix`, and any `/api/…` address
  shaped like a page, such as `/api/tags`. Rewrites in `next.config.ts` now send
  such URLs to the site's own 404 page, in English, before `[lang]` can match
  them. `/_next/…` is left out, and the proxy still redirects URLs such as `/xx`.
  This includes icons and share images under an unsupported first segment, such
  as `/api/icon`, which used to return an image. Real API routes are unchanged.
- **`/ja/…` and `/en/…` addresses that match no route now show the site's own 404
  page** (#316), still with status 404. Until now, they showed the Next.js
  default, despite the v1.20.0 entry for #300.

## [1.20.0] - 2026-11-29

**HoloSphere is rebuilt around songs and their artwork** (Epic #287). Search
comes first, the videos' own pictures carry the design, and each talent's page
takes that talent's colour.

No migrations and no additional YouTube API quota. The nightly jobs are
unchanged, so no derived table needs to be rebuilt after the deploy. Production
speed has not been measured for this release; #289 stays open until it is.

### Added

- **Home starts with search** (#296 → #301). Below the search field are links to
  covers, originals, collabs and all songs with their counts, four songs picked
  by how many talents sang or danced them, and songs gaining views. This
  replaces the section cards. Home now reads the database through the cached
  queries; it still prerenders.
- **Search finds songs and talents, not only videos** (#297 → #302). `/music?q=`
  shows the best-matching song first, up to five more songs, and up to eight
  talents. These matches ignore the filters, and the song's counts include the
  Shorts and karaoke that the video list hides by default.
- **Song pages show the whole song** (#298 → #303): a wall of artwork, a link to
  the first video, and every video in posting order. `?kind=` filters by
  original, cover or dance cover, and `?all=1` opens the full list.
- **Talent pages in the talent's own colour** (#299 → #304, #307 → #312). The
  talent page and its music page use it, lightened where needed for readable
  text. The talent page also adds their artwork, most viewed songs, recent
  originals, and a section on how the mix of their videos has changed. That
  section compares a talent only with their own past: years with fewer than 10
  videos are gaps, and it ends at the newest year with at least 10.
- **A 404 page in the site's design** (#291 → #300), replacing the Next.js
  default, which was white in light mode. Missing pages can still return HTTP
  200 (#284).

### Changed

- **New design across the site** (#291 → #300): a dark navy theme with a
  light-blue accent, IBM Plex Sans JP and a text-only logo, whatever the
  device's colour scheme. The icons and share images use the new colours too.
  The header no longer sticks to the top. Its order is Music, Talents, Tags; on
  phones, Music and Talents stay visible, while Tags and the language switch are
  in the menu. Closing that menu with Escape returns focus to its button.
- **Song pages include Shorts and karaoke by default** (#298 → #303). This also
  applies to existing links without `shorts` or `karaoke`, such as
  `?sort=views`. Links with `?shorts=only`, `?shorts=include` or `?karaoke=1`
  still filter as before. Originals are no longer pinned first.
- **Song share images count videos, not covers** (#298 → #303, #307 → #312).
  `/api/og/song` now takes `videos`. Old URLs with `covers` still show their
  cover count, but `covers` is ignored whenever `videos` is present, even if its
  value is invalid.
- **Badge colours changed across the site** (#299 → #304). Text and background
  now come from a single `tone`; before, conflicting classes could give the
  wrong colours. Don't set `Badge` colours through `className`. Video-kind
  labels (cover, original, dance cover) are no longer colour-coded (#300).
- **Clearer dates on view counts** (#298 → #303). The rising board on `/music`
  labels its own date "Calculated on …". `music.footer.dataAsOf` now reads
  "Latest view-count update across all music: …". That is the newest update in
  the whole music catalogue, so the videos on screen may be older. Both dates
  come from the same data as before; only the wording changed.
- **Simpler music lists** (#297 → #302). Phones show videos as rows. Filter
  choices with no results are hidden unless selected, and "Clear all filters"
  appears only when a filter is active. When Shorts and karaoke each add nothing
  on their own, a new choice adds karaoke Shorts. On `/music`, the two song
  boards moved below the videos and are hidden during a search.
- **The "Passed down" board counts everyone who took part** (#297 → #302), not
  only the hosts, to match the song pages.
- **Name search on `/talents` ignores kana type and character width**
  (#297 → #302), like the music search.
- **Large artwork loads directly from YouTube's image host** (#296 → #301),
  falling back to smaller files, so it doesn't use the Vercel image quota.

### Fixed

- **A talent's TOP 5 and song history no longer include dance covers without
  singing** (#299 → #304). Those videos stay in the list below.
- **Average stream length shows "—" for a talent with no streams** (#299 → #304),
  not zero.
- **Two notes described view counts wrongly** (#297 → #302, #298 → #303). The
  rising board covers up to 7 days ending at each song's latest reading, not all
  the time since tracking began. Song pages show YouTube's total view counts,
  not only the views since tracking began.
- **Better text contrast** (#291 → #300, #299 → #304) in secondary text, the
  branch matrix, the word cloud and the devotion meter.

### Removed

- **Like and comment counts** on music video cards and song pages (#297 → #302,
  #298 → #303). Song pages also lose visible video titles (screen readers still
  get them), durations, year dividers and the "First to cover" badge.
  View-milestone badges are gone from `/music` and song pages, but stay on
  talents' music pages.
- **The music teaser on talent pages** (#299 → #304), replaced by the song
  sections.
- **sashigane** (#285 → #286, #291 → #300). Its design tokens were added and
  removed during this cycle and never reached production. The site's own tokens
  are in `src/app/globals.css`.
- **Unused components**: `SectionCard`, `SongLineage`, `SongHubControls` and
  `MusicTeaserCard`.

### Internal

- **Facet counts are calculated in one pass** (#294 → #295) instead of 13.
- **Playwright 1.65.1** (#292 → #293), because 1.60 couldn't install browsers on
  GitHub's Ubuntu 26.04 runners.
- **Second-opinion tooling** (#288 → #290): `scripts/ai/ask.sh` runs Codex or
  Gemini on a throwaway clone. `docs/AI_ROLES_PLAYBOOK.md` describes the roles.

## [1.19.1] - 2026-08-06

### Fixed

- **A song fragment is not a release — and everything else about a clip is**
  (#280). Since the #203 sweep, an unratified rule had been applied by hand:
  "casual clips (サビだけ / 生歌 / MIXなし / 切り抜き / FanCam / 推しカメラ /
  一発撮り) should not be `cover`/`original`". Measured against production before
  formalising it, that rule was far too wide: 推しカメラ and FanCam (72 + 24
  videos) are one performer's camera angle on a live, 生歌 (56) is the 「◯日後に
  3D化」 shorts singing the whole song unmixed, 一発撮り (13) is the THE FIRST
  TAKE format, and 公式切り抜き (14) is an official cut of a live performance —
  **~150 real performances**, differing only in how the audio was finished or
  which camera shot it. The catalog already separates all of them by the Shorts
  facet, since they are ≤1 minute.
  So the ruling is now "did they perform the **whole song**", not "is it a
  polished release", and only 「サビだけ」/「サビのみ」 says out loud that they did
  not. The prompt states **both** halves — writing only the exclusion makes the
  model sweep in the neighbours — and a deterministic guard
  (`stripFragmentMusicCategories`) enforces the fragment half, because the
  failure that started this was the classifier labelling videos *of the same
  series* inconsistently, which a prompt cannot fix. The fragment declaration
  outranks a release declaration: 「サビだけ歌ってみた」 claims both, and the
  fragment is the more specific fact. Both deterministic guards now run from one
  entry point (`applyMusicCategoryGuards`) so a future ingestion path cannot pick
  up one and miss the other.

- **Work names, medleys and event names stop posing as songs** (#278, the fourth
  song-stoplist wave after #199/#209/#211). A *work* name is the worst kind of
  fake hub: it does not merely fail to be a song, it merges different songs into
  one. `Love Live!` (10 videos) held 愛♡スクリ〜ム！, 輝夜の城で踊りたい,
  それは僕たちの奇跡, START:DASH!!, Hello,星を数えて and もぎゅっと"love"で接近中!
  as a single "song"; `ニコニコ動画組曲メドレー` (9) held 鳥の詩, アンインストール,
  ハレ晴レユカイ and the rest of a cover series. Stopped alongside them: the
  release-format leftovers (`Original Song 3D MV`, `3D LIVE映像`, `Teaser`,
  `EP Trailer`, `儒烏風亭らでん #shorts`), medleys — which have no single title to
  be a hub for — and occasion names (`1周年記念`, `holoX3周年`, `ReGLOSS 3D LIVE`,
  `ホロライブ大運動会`, `有馬記念`). Audited against production: 58 videos lose a
  bogus song tag and 32 end up with no hub at all, every one of them a video whose
  real title exists only in its YouTube title — no hub beats a hub that merges six
  different songs. Matching stays **exact**, which is what keeps the real
  `ENDLESS FES`, `Live Again`, `POKÉDANCE`, `SUNNY DAY SONG` and the whole
  「…ソング」 family intact despite the list stopping entries that contain those
  same words.

- **A hard-cap Gemini 429 now says WHICH hard cap it is** (#276). Both the
  scheduler's failure line and the backfill harnesses reported every
  non-retryable 429 as "the Gemini daily quota looks exhausted". On 2026-08-05 the
  real cause was `Your prepayment credits are depleted` — a **billing** outage,
  which does not come back at midnight Pacific. The wording sent the operator off
  to wait for a reset that was never going to happen: production ingestion sat
  degraded (`ingested: 0`, new videos unclassified) and the #189 dance backfill
  was parked on "re-run after the quota resets". The retry *behaviour* was right
  all along — a 429 without a server-advised `retryDelay` is failed fast either
  way — so only the diagnosis was broken, which is precisely why it was able to
  mislead quietly. `classifyHardCap` now reads the cause out of the response body
  at the point where the whole body is still in hand (the error message keeps only
  its first 200 characters), `HttpError` carries it, and `describeHardCap` is the
  single source for the operator-facing sentence — "does NOT reset at midnight;
  top up billing" versus "resets at midnight Pacific". A body that says neither
  falls back to neutral wording rather than guessing: a confident wrong diagnosis
  is the failure being fixed here. That is also why the billing match is narrow —
  it names the balance or the billing account, and ignores the "please check your
  plan and billing details" boilerplate that rides along on *every* Gemini quota
  429, which would relabel a per-day quota (that really does reopen at midnight)
  as an outage that never heals. The `/api/ingestion/poll` summary gained
  `quotaReason` so the GitHub Actions failure line can name it; `quotaExhausted`
  and its threshold gate are unchanged.

## [1.19.0] - 2026-08-05

### Changed

- **The tag-repair harness relabels existing 踊ってみた rows** (#189, part 2 of 2).
  With `dance` in the vocabulary, the re-classification harness stops deferring
  dance covers (the #203 sweep parked them under a `dance-deferred` verdict) and
  now writes the correction: the re-extraction's `dance` category replaces the
  sung one it wrongly carried. When the re-roll drops the sung category *without*
  saying "dance", but the title declares 踊ってみた with no sign of singing, the
  relabel is applied **deterministically** — otherwise an LLM omission would drop
  the row out of the music slice entirely. That deterministic rule is narrow on
  purpose: the old broad dance signal (ダンス, "dance cover", any dance-ish tag)
  was safe only while its outcome was "change nothing"; a rule that writes has to
  be high-precision, so it requires the exact 踊ってみた phrase. A new
  `--tier dance` population targets the sweep at rows that declare a dance rather
  than re-running the whole ~5.7k tier-1 population the #203 sweep already settled.
  The harness also gained **`--apply-plan <file>`**, which writes an audited plan
  verbatim with zero classifier calls. Until now `--apply` re-ran the
  classification, so what landed was a fresh re-roll rather than the rows that
  were reviewed — and a sweep that exhausted the daily Gemini quota mid-run could
  not be applied at all. Replaying the audited file fixes both, and
  `--exclude-ids` carries the audit's veto list.

- **`dance` is a stream category, and 踊ってみた stops claiming to be a sung cover**
  (#189, part 1 of 2). The classifier's vocabulary had no dance category, so a
  踊ってみた was labelled `cover` — measured on the corpus, **1,034 of the music
  slice's 4,629 videos (22%) are dance covers**, and only a third of them carried
  even a `dance` sub-tag. The display layer papered over it with a title
  heuristic (#185/#187). Now `dance` is a first-class category: a pure dance
  cover is `dance` alone, and a video where the talent sings *and* dances
  (歌って踊ってみた) carries both `cover` and `dance`.
  The music **slice** — the population `/music`, the song hub and the nightly
  `music_songs` rollup read — widens to `cover ∪ original ∪ dance`
  (`MUSIC_SLICE_CATEGORIES`, **migration 0020** widens the matching partial
  index), so a dance cover stays in its song's lineage with a 踊ってみた badge
  while `/music`'s catalog list still excludes it: the list is about songs as
  sung. The per-song counters now describe sung versions only, and a talent's
  discography counts originals explicitly rather than as "everything that isn't
  a cover" — which would have counted dance videos as originals.
  Existing rows are unchanged by this half; the backfill that relabels them
  follows.

### Changed

- **The talent growth chart reads a precomputed rollup instead of sorting the
  unbounded history table** (#190). `getTalentGrowth` ran
  `video_id IN (…every hosted video…) ORDER BY captured_at DESC LIMIT 5000`
  against `video_stats_history` — the one table that grows without limit. The
  primary key is `(video_id, captured_at)`, so an `IN` list cannot produce
  `captured_at` order from the index: Postgres fetched every matching row and
  sorted it, on every cold request, growing as history accumulates. The 5,000-row
  cap that bounded the result was its own trap — each sweep writes about one row
  per video and the busiest talents host ~3,200 videos, so the cap is under two
  sweeps' worth, and the intended 90-day window would have quietly collapsed to a
  couple of days as history deepened. The nightly job now folds the same pure
  `buildGrowthSeries` into a per-talent `talent_growth` row (**migration 0019**),
  reusing the history read the Resonance Replay rollup already performs, and the
  page reads one small row. Verified against the real dataset: the stored series
  is identical to what the old query produced for the three largest catalogues.
  A talent without enough history to draw a trend has no row, and the chart shows
  the same empty state as before.
- **The collection dashboards no longer read the whole `streams` table on every
  request** (#190). The category trends (`/tags`), the cross-branch collaboration
  matrix and the airtime leaderboard (`/talents?view=activity`) each derived
  themselves from all ~90,000 stream rows per render. Streaming them behind
  `<Suspense>` (#184) stopped them blocking the page but not the cost: `use cache`
  does not persist between Vercel serverless invocations, so every cold instance
  paid the full scan and re-derivation again. The nightly analytics job now folds
  all three from the keyset scan it already runs and stores them as
  `analytics_snapshots` rows (`category_trends`, `branch_matrix`,
  `airtime_leaderboard`) — **no migration**, since that keyed-JSONB table already
  exists — and each page reads one small row instead. The accumulators are held to
  their builders by equivalence tests (`_dashboard.test.ts`), and the whole rollup
  was checked against the real 90k-row dataset before shipping: identical output for
  all three boards.
  The airtime snapshot deliberately stores **talent ids and totals only** — no names
  or colors. Those are resolved per request from the live roster, so a rename or a
  locale switch is never served from a nightly-frozen copy (the leaderboard's
  tiebreak sorts on the localized name).
  CI now runs the analytics job after seeding, so a rollup that throws — or writes a
  payload the read layer would reject — fails the build instead of quietly emptying
  a dashboard in production.
- **The release flow now applies production migrations and smoke-checks the
  deploy** (#197). v1.14.0 shipped `music_songs` without applying migration
  0018 to production Neon, and the Music page threw `relation "music_songs" does
  not exist` — because `docs/WORKFLOW_RULES.md` §3 had no step that applied
  migrations; it relied on a hand-written note in each release's summary. §3 now
  inventories the release's migrations (`git diff --name-only main...release/… --
  drizzle/`), applies them with `npm run db:migrate:prod` **before** the merge
  (additive schema is backward compatible with the code already deployed, so
  applying first removes the window where new code meets an old schema; a
  destructive change gets the two-release expand/contract treatment instead),
  and requires a production smoke check afterwards — including a raw `curl -I`
  for new or retired routes, the check that caught the v1.18.1 redirect bug.
  Derived tables that a nightly job fills are called out explicitly: they are
  empty right after the migration, so the generating script is run once or the
  next cron run is awaited, and the release notes say which.

## [1.18.1] - 2026-08-04

### Fixed

- **The retired `/{lang}/music/talents/{id}` returned 200, not 308** (#264).
  Found by checking production's raw responses after the v1.18.0 deploy: the
  sibling redirects (`/analytics`, `/orbit`) are static paths and resolve fully
  at request time, but this one has a dynamic segment and no
  `generateStaticParams`, so the request was served a prerendered shell
  (`x-nextjs-prerender: 1`) and the route's `permanentRedirect` only landed once
  the streamed payload arrived. A browser followed it — which is why the e2e
  passed — but a crawler or any non-JS client saw the 200, leaving the old URL
  competing with the new one in search results. The proxy now matches the path
  before rendering and emits a real 308, carrying the query string and
  re-emitting a percent-encoded id exactly as it arrived.


## [1.18.0] - 2026-08-04

**An object-oriented information architecture.** The site had grown board by
board, and it showed: the same talent appeared in three near-identical row
shapes, eight boards rendered a talent's full identity while offering **no way
to open that talent** (their only link went off-site to YouTube), a talent had
*two* single views at different URLs, and two routes — `/analytics` and `/orbit`
— were named after a purpose and a visualization rather than after anything a
visitor would name.

This release reorganizes the product around its **objects**: Talent, Song,
Video, Branch, Tag. Every object that can be seen can now be opened, every
object has one canonical URL, and the views that were routes-by-accident became
presentations of the collection they were always about. Every old URL
308-redirects, so shared links and search results keep working.

No schema changes, **no new queries**, and **no additional YouTube API quota** —
the new surfaces are compositions of the cached reads the app already shared.

### Added

- **`docs/OOUI_MODEL.md`** (#242 → #247) — the canon the refactor is measured
  against: the objects, the view matrix with each one's current and target URL,
  the navigation graph, the vocabulary, and the guards the refactor must not
  relax. Two modelling decisions are recorded rather than left implicit —
  Collaboration stays a *relationship* (no URL: n² pairs, already expressed on
  both talents' pages), and Video deliberately gets **no single view** (the
  intent behind selecting a video is to watch it on YouTube).
- **A shared object-view layer** (#243 → #248) — `TalentRef` / `VideoRef` view
  models plus `TalentChip`, `VideoRow`, `TrendSparkline` and `RankingBoard`.
  This is the single definition site for the YouTube watch URL (ten hand-written
  copies before) and the unknown-talent fallback color (five), and the three
  snapshot boards now share one enrichment instead of three copies of the same
  `flatMap`.
- **`/tags/[tag]`** (#253 → #254) — one tag's view: the streams carrying it and
  the talents who stream it. Tags were the axis of three boards with nowhere to
  go; you could see that a talent streams a game and never find out who else
  does. A talent's top-game badges link here.
- **`/tags`** (#257 → #260) — the tag overview, carrying the two boards whose
  axis is the tag rather than the talent (engagement by tag, category trends).
- **`/branches/[branch]`** (#255 → #258) — one branch: who is in it, and how much
  it streams. A branch had a param codec, display labels and an entire
  collaboration matrix built on it, yet no view of its own.
- **`/music/songs`** (#256 → #259) — the Song collection, ordered most widely
  covered first. Song had a single view (its cover lineage) and no collection at
  all: the only way to reach one was to notice a cross-link on a video card.
- **A view switch on `/talents`** (#257 → #261) — the directory (default), the
  collaboration map, and the activity dashboard, as `?view=` presentations. The
  switch is `<Link>`s, so each view has a URL that can be shared, and the
  default serializes to the bare collection URL.
- **A shared `Breadcrumb`** (#244 → #249) — three pages had grown their own copy
  with three different markups, one not even wrapped in a `<nav>`.

### Changed

- **Every object on screen can now be opened** (#244 → #249). `NowRising`,
  `Comeback`, `CrystalBall` and `CrossBranchCovers` link each talent to their
  page, and the collaboration graph gains an explicit drill-in for the selected
  talent. Selection keeps its existing meaning — scoping the highlight — because
  a graph that navigates when you filter it is a trap.
- **A talent's music page moved beneath the talent**: `/{lang}/music/talents/{id}`
  → **`/{lang}/talents/{id}/music`** (#251 → #252). One object, one canonical
  URL, with its other views hanging off it. Its breadcrumb now leads back to the
  talent — the list the visitor actually came from — rather than to the catalog.
- **`/analytics` and `/orbit` became presentations of the talent collection**
  (#257 → #261): `/{lang}/talents?view=activity` and `?view=collab`. Metadata
  branches on `?view=` so each keeps its own title and description, and the
  sitemap lists the collection once rather than the presentations.
- **`SongCard` → `VideoCard`** (#256 → #259). The card carries a video id, a
  duration and a view count and links to one upload; a *song* is the work
  several of those are versions of, and it now has the name.
- **The nav is one link per object with a collection**: Talents, Music, Tags.
  `Analytics` and `Orbit` named a purpose and a visualization, and both are
  reached from the view switch now.
- **`src/domain/` is grouped by the object each builder describes** (#245 →
  #250) — `talent/`, `song/`, `video/`, `branch/`, `tag/`. The modules that
  describe a relationship, a time series or geometry (`graph`, `timeline`,
  `heatmap`, `sparkline`, `layout`, `buckets`) stay at the root, because forcing
  them under an object would produce a tree that contradicts the dependencies.
- **The URL codecs are split per object** (#245 → #250): `music-url.ts` carried
  three objects' URLs at once and becomes `video/video-url.ts`,
  `song/song-url.ts` and a talent entry in `talent/talent-url.ts`, with the
  `?shorts=` / `?karaoke=` grammar they share in `domain/search-params.ts`.
- **Two page-level derivations moved into tested builders** (#245 → #250): the
  catalog's cover counts (which had derived a card's song key and its displayed
  count with two different expressions) and the talent page's content-mix bar.

### Fixed

- **`DashboardCard` silently dropped `data-testid`** (#257 → #260) — a page could
  pass one and it would not exist in the DOM, which is worse than not offering
  the prop at all. Two such dead attributes were already in the tree.
- **The airtime leaderboard handed out locale-less links** (#244 → #249), which
  the proxy could re-negotiate back to `en` for a reader browsing `ja`.
- **`CrystalBall` sent an unused `currentViews` to the client** on every row.

### Removed

- **`/analytics` and `/orbit` as pages** — both now 308 to their presentations.
- **`/music/talents/[talentId]` as a page** — 308s to the talent's music
  sub-view, **carrying its query string**, so a shared filtered view does not
  silently reset.
- The `analyticsLink` / `backToCatalog` dictionary keys, whose UI they replaced.


## [1.17.0] - 2026-07-26

**A Talents section, a hub home, and one icon vocabulary.** Before this release
the site had four bodies of work but an information architecture that only
exposed three: a talent's own page lived under `/analytics/[talentId]` and had
**no directory at all** — the only way in was drilling down from a dashboard
board. This release gives talents their own section with a proper entry point,
turns the home page into a signpost for all four surfaces, and adds the content
view the talent page was missing (recent videos, with thumbnails). It also
finishes the icon-unification started in v1.14.0 (#191): the last text glyphs
become SVGs, and a long-standing bug that silently ignored every icon size is
fixed.

No schema changes and **no additional YouTube API quota** — the new thumbnails
are derived from video ids already in the database.

### Added

- **`/talents` roster directory** (#224 → #228) — cards grouped by branch with a
  name search and branch chips. The URL is the only view state (`?q=` `?branch=`),
  so the whole surface is a GET form plus `<Link>`s, with a correct
  back-button and URLs that can be shared. Names match in either script, so "Fubuki" and "フブキ"
  find the same person regardless of locale. Ordering is editorial (branch →
  generation → debut) and the cards carry no metric — the directory is a finding
  aid, not a leaderboard (the no-shaming rule).
- **Recent Videos on the talent page** (#226 → #229) — the newest uploads with
  their thumbnails, so the page opens on what the talent actually made rather
  than only aggregate charts. Thumbnail URLs are derived from the video id
  (`i.ytimg.com/vi/<id>/…`), so this costs **zero YouTube API quota** and adds no
  request-path fetching; deleted/private videos fall back to a brand-tinted
  placeholder. Deliberately shows no view counts — it is a "what's new" strip,
  not a ranking.
- **Home hub** (#225 → #230) — `/` is now a signpost with one card per section
  (Talents, Music, Analytics, Orbit), each stating what is actually there. It
  reads no tables at all, so it prerenders statically and is the cheapest page on
  the site to serve.
- **`Icon` `size` prop** (#233 → #236) — `text` (1em, the default) plus fixed
  steps `xs`–`xl`, emitting exactly one size class.

### Changed

- **Talent pages moved to `/talents/[talentId]`** (#223 → #227). Old
  `/[lang]/analytics/[talentId]` URLs **308-redirect**, so shared links and search
  results keep working; the sitemap, hreflang alternates and OG urls all follow.
  Path building is centralised in a pure `talent-url.ts` helper. The talent
  page's breadcrumb now returns to the directory, which is its real parent.
- **Orbit moved to `/orbit`** (#225 → #230) — the collaboration map and activity
  timeline are unchanged, they simply have their own URL now that home is a hub.
  The brand mark in the nav became the link back to the hub, and the nav is
  Talents → Music → Analytics → Orbit.
- **Every UI symbol is now an SVG from the shared `Icon` set** (#231 → #232,
  #234 → #235) — link arrows (`→`/`←`), the selected-facet check (`✓`), and the
  trend direction marks (`▲`/`▽`/`—`). Text glyphs render in whatever the
  viewer's font supplies, so their weight and baseline drifted per platform and
  clashed with the surrounding line art. Two side effects worth naming: decorative
  glyphs no longer sit **inside translated strings** (`backToCatalog` carried a
  `←`; two `nowRising` labels carried a `▲`), and the trend pair is now
  symmetrical — the old filled-`▲`-against-hollow-`▽` gave "rising" more visual
  weight than "falling", editorialising a neutral fact.

### Fixed

- **Icon size overrides were silently ignored** (#233 → #236) — `cn` is a plain
  join with no `tailwind-merge`, so `<Icon className="h-6 w-6" />` left both the
  component's `h-[1em]` default and the caller's `h-6` in the class attribute,
  and Tailwind's **stylesheet order** — not the attribute order — handed the win
  to the default. All eight size overrides in the app were dead, silently
  rendering at 1em, as was the icon gallery itself. Fixed with the `size` prop
  rather than switching `cn` to `tailwind-merge`, which would have changed class
  resolution app-wide to fix one component. `cn`'s doc comment, which claimed
  later arguments win by source order, was wrong and is corrected.

### Internal

- Source-level guard tests: no text glyphs in rendered UI or in the locale
  dictionaries, and no `h-*`/`w-*` sizing passed to `Icon` via `className`. Both
  were verified to fail on a deliberately reintroduced violation rather than
  passing vacuously.
- `Icon.test` now asserts that exactly **one** height utility is emitted per
  size. Counting is what catches this bug shape — the previous
  `toHaveClass('h-8')` passed happily while the icon rendered at 1em — and a
  `Sizes` story measures the real rendered boxes in a browser.
- Shared `?branch=` URL codec (`branch-param.ts`) between the music catalog and
  the talent directory, so the two grammars cannot drift; `GENERATION_LABELS`
  promoted out of `CollaborationGraph` into `domain/types`.

## [1.16.0] - 2026-07-25

**Music tagging accuracy — the re-classification harness and two classifier
failure classes closed.** Phase 2 of the tagging-accuracy epic (#198): the
pre-#206 backfill left announcement/after-talk/chat streams inside the
`cover`/`original` music slice. This release ships the operator harness that
re-ran the hardened prompt over the whole Tier-1 candidate population (already
applied to production: 1,118 rows + a 41-row delta, `music_songs`
2,760 → 2,521), plus two prompt/guard hardenings for failure classes the
original rules could not catch.

### Added

- **`repair-tags` re-classification harness** (#203 → #215) —
  `src/scripts/repair-tags.ts` + pure, unit-tested `_repair-tags.ts`. Re-runs
  the hardened extraction prompt over a candidate population using only
  persisted metadata (title + stored description + duration — no YouTube API
  calls) and applies a conservative diff: category removals/additions,
  cover→original promotions, and pure sub-tag gains are written; sub-tags of
  agreeing rows are never churned; `original`→`cover` downgrades and all dance
  rows (deferred to #189) are kept. Dry-run by default with a timestamped JSON
  audit plan; `--apply` writes `tags` AND `raw_tags` in one transaction (the
  repair *is* the latest extraction, so a later `normalize-tags` rebuild
  preserves it). Gemini hard-cap 429s abort the sweep; `--max-calls` caps
  spend.

### Fixed

- **Reveal/announcement streams premiering a song are not the release**
  (#216 → #217) — a song being premiered or played *during* an
  お披露目/announcement stream no longer makes the stream itself a
  `cover`/`original` release (the trap that kept a "new-hairstyle reveal +
  歌みた公開" stream in the music slice).
- **Long streams with 楽曲リンク description boilerplate are not song
  releases** (#218 → #219) — a 57-minute variety live stream was tagged
  `cover` off nothing but the standard 楽曲各配信サービスリンク (lnk.to) promo
  block in its description, and the misclassification was deterministic (the
  hardened prompt reproduced it, so the repair harness planned
  `keep/unchanged`). The extraction prompt now receives the video runtime
  (`ExtractInput.durationMin`) with an explicit rule that release videos are
  short and streaming-service links are promotional boilerplate, and a
  deterministic backstop (`stripImplausibleMusicCategories`, corpus-measured
  15-minute boundary) strips `cover`/`original` from any longer video whose
  title carries no release signal — applied inside `extractStreamMetadata`,
  the choke point shared by the poll route, the backfill CLI, and the repair
  harness. The reported production row was repaired ahead of this release via
  the harness (`cover` → `chatting`).

## [1.15.1] - 2026-07-22

**Music tagging accuracy — fake-hub hotfix.** Two same-day user reports of song
hubs minted from format words. A new leak route was identified: the
`normalize-tags` recurring-bracket-series step appends title-bracket strings
(【手書き】, 【Official MV】…) to `tags` — invisible to the song-tag stoplist,
which only knew the curated `KNOWN_SERIES`. On `cover`/`original` videos those
strings fell into the song-name slot and minted fake hubs. Data-only fix at the
domain layer; no migration. The pre-#206 *category* misclassifications surfaced
by the same reports (chat streams tagged `cover`, compilations tagged
`original`) are out of scope here and tracked for the phase-2 re-extraction
harness (#203).

### Fixed

- **Fake song hubs from format words** (#209 → #210, #211 → #212) — 29 audited
  entries added to `NON_SONG_FORMAT_TAGS`: the reported 手書き family and
  作業用BGM/BGM/OST words, plus the recurring bracket-series markers
  (Official MV, Cover MV, アニメMV, ORIGINAL SONG+MV, Short Cover, アカペラ
  family, ALBUM収録曲 family, 新曲, FANCAM VER., 歌って踊ってみた, …), which
  also retires the `Official MV` leak carried over from v1.15.0. Every entry
  was machine-verified against a PROD-restored DB: 31+ music rows lose only a
  bogus song tag, and no real song title is erased (near-misses like GHOST,
  Lost my music, and bracket-discovered genuine titles such as
  爆ラブ＋ケミストリー keep their hubs). Fake hubs disappear on the next
  nightly `refresh-analytics` run after deploy.

## [1.15.0] - 2026-07-22

**Music tagging accuracy, phase 1** (epic #198) — three user-reported data-quality
defects on the music pages traced to one root cause: both music-page membership
and song-hub grouping trust the ingestion-time classifier's tags unverified. This
release ships the deterministic half of the fix (the classification-rerun
backfill follows as phase 2, #189/#203). No migration; the companion data
operations (`normalize-tags` fold + a 4-row spot fix) were already applied to
production directly (#202).

### Added

- **Song-title alias folding** (#200) — curated song clusters in the existing
  synonym seed merge hubs the classifier had split across spellings: オドループ
  absorbs its romanizations *and* the lyric mis-title 「踊ってない夜を知らない」;
  フォニイ, ビビデバ, 強風オールバック, アイドル (`IDOL`), きゅうくらりん fold
  likewise. A new song-key-space lookup (`canonicalTagForSongKey`) resolves
  alias URL segments — including hyphenated multi-word keys like
  `kyoufuu-all-back` that the whitespace-stripped tag lookup structurally
  misses — and the song hub 308-redirects them to the canonical URL, so
  previously shared links keep working.

### Changed

- **Extraction prompt hardened for music** (#201) — `cover`/`original` are now
  spelled out as *song-release* categories only (never announcements,
  anniversary streams, chat about music, making-of videos, or animation works),
  and the music sub-tag must be the song's *official title* — never a lyric
  line or a format word, omitted when undeterminable. Validated against the
  four reported mis-classifications (all corrected) with positive controls
  preserved.

### Fixed

- **Fake song hubs from format words and unit names** (#199) — the song-tag
  stoplist now stops release-format markers (`animation`, `Animation MV`,
  `Official Music Video`, `オリジナルソング`…), occasion words (`anniversary`,
  `推しカメラ`, `歌番組`…), and duo/generation names the talent roster cannot
  cover (`FUWAMOCO`, `SorAZ`, `ReGLOSS`, `FLOW GLOW`). Every entry was audited
  against the corpus: the real title is always a sibling tag, so grouping only
  improves — the phantom `/music/songs/animation` hub 404s and its videos
  regroup under their actual titles.

## [1.14.0] - 2026-07-22

**The Music pages, phase 2 (“Should”)** — v1.13.0 shipped the music catalog, song
hub, and talent music page entirely on data the app already held. This release
adds the *derived* music surfaces that needed a little precomputation: a nightly
job rolls the music slice into two purpose-built tables, and the new
discovery/celebration surfaces read from them. Everything stays on the cached,
DB-only request path with **zero additional YouTube API cost**, and the
**no-shaming** principle holds throughout. The release also carries a UI polish
pass — decorative emoji become a cohesive inline-SVG icon set — and a batch of
music-catalog and analytics fixes.

> **Deploy note:** this release adds **migration `0018`** (`music_songs`,
> `music_rankings`, and a partial `streams_music_recent_idx` index). Apply it to
> production Neon (`npm run db:migrate:prod`) as part of the deploy — the phase-2
> music surfaces and their nightly derivation job read these tables.

### Added

- **Nightly music-derivation foundation** (#158, #173) — two derived tables
  (`music_songs`, `music_rankings`) plus a partial `started_at DESC` index over
  just the cover/original slice (migration `0018`), populated by the existing
  nightly analytics job. No new cron, no new API cost — the foundation the
  phase-2 surfaces read from.
- **Now Rising: Music + 歌い継がれた曲 + analytics teaser** (#159, #174) — a
  music-scoped “Now Rising” board, a “songs carried on across talents” surface,
  and an analytics teaser entry point into the music slice.
- **Anniversary + view-milestone badges** (#175, #179) — song cards celebrate an
  upload’s n-year anniversary and view-count milestones (e.g. 100K+). A fact
  about the upload’s own history, never a cross-talent rank.
- **Cross-branch discovery on the song hub** (#176, #180) — surfaces the same
  song performed across *different* branches, turning a shared song-name tag into
  a cross-branch lineage.
- **Song-history timeline on the talent page** (#177, #181) — a per-talent
  vertical timeline of singing milestones (first song / first cover / first &
  latest original), in upload order with fixed spacing (no ranking, no stretched
  time axis).
- **Bespoke OG share card for the song hub** (#178, #182) — `/api/og/song`
  renders a purpose-built Open Graph image for `/music/songs/[songKey]` links.

### Changed

- **Decorative emoji → cohesive inline SVG icons** (#191, #192) — a shared
  `Icon` component (currentColor line-art, `aria-hidden` by default, sized via
  `className`) replaces every rendered decorative emoji across the analytics and
  music surfaces (song-history milestones, anniversary/trophy badges, Devotion
  Meter, Now Rising, Comeback, Fandom Pulse, growth empty states, song-lineage
  pioneer, thumbnail placeholder). Glyphs now inherit the surrounding muted text
  color instead of clashing full-color emoji; accessible labels are unchanged.
- **InfoTooltip test/story coverage** (#172) — colocated stories
  (populated / empty / edge / localized) close the last Storybook hard-gate debt.

### Fixed

- **踊ってみた (dance) excluded from the `/music` catalog list** (#186) — dance
  covers no longer appear alongside sung covers in the catalog grid.
- **踊ってみた entries labeled correctly on the song hub** (#188) — dance entries
  are labeled 踊ってみた, not 歌ってみた.
- **Devotion Meter circles no longer squished** (#193, #194) — the 最近の推移
  trend endpoint and the ざわめき buzz dots rendered as horizontally-stretched
  ellipses inside a `preserveAspectRatio="none"` SVG; the circular marks now sit
  outside the stretched coordinate space and stay true circles at any tile width.

### Performance

- **Streamed heavy analytics boards** (#184) — the dashboard paints without
  waiting on the whole streams read, so the heavy boards no longer block first
  paint.

## [1.13.0] - 2026-07-19

**The Music pages** (Epic #153) — a dedicated home for Hololive's 歌ってみた
(covers) and original songs, carved out of data the app already held. The music
slice (cover/original tagged streams, ~5.5K videos across the roster since 2018)
was previously only reachable through the general activity views; this release
gives it three purpose-built, mobile-first, EN/JA surfaces built entirely on the
existing cached reads — **no new database tables, no migrations, and zero
additional YouTube API cost.**

The distinguishing asset is the **song-name tag**: because many music videos
carry the song they perform as a tag, the app can group *the same song across
talents* — so a cover isn't just one video, it's a lineage. Throughout, the
existing **no-shaming** principle holds: the one place rank numbers appear is a
talent measured against their own catalog; the song hub tells its story in
upload order, never as a leaderboard.

### Added

- **`/music` catalog** (#155, #162) — every cover and original in one searchable,
  facetable grid. Zero-JS search (a plain GET form), URL-as-state facets
  (type / solo·collab / branch / Shorts / karaoke), and server pagination — the
  URL is the single source of truth, so every view is shareable and the back
  button just works. Karaoke live archives and Shorts are excluded by default,
  each behind a toggle that shows how many it would add. The only client-side
  JavaScript is a thumbnail `onError` fallback.
- **`/music/songs/[songKey]` song hub** (#156, #163) — the cover lineage of one
  song: every version, in the order they were sung, with the original pinned and
  the chronological first cover badged "first to cover". A "by views" lens is
  available opt-in, but never as a ranking — no positions, no comparison bars.
  Doubles as an SEO landing surface for "&lt;song&gt; hololive cover" searches.
- **`/music/talents/[talentId]` discography** (#157, #164) — one talent's music,
  hosted and guested, with an own-history **top 5** (the sole ranked section in
  the app, measured only against that talent's own songs) above the same
  searchable grid, scoped to them. Links across to their analytics page.
- **Music nav entry** (Orbit → Music → Analytics) and a full `music.*` EN/JA
  dictionary namespace.
- Pure music domain layer (#154, #161) — `src/domain/music.ts`,
  `song-key.ts`, `song-lineage.ts`, `oshi-song-top.ts`, `song-hub.ts`,
  `music-url.ts` — all framework-free and exhaustively unit-tested, with the
  single cached `getMusicCatalog()` read every page derives from in memory.

### Fixed

- **`#shorts` classification** (#167, #168) — an uploader's `#shorts` title
  hashtag is now honored as intent, gated by YouTube's 3-minute Shorts ceiling
  (raised from 60s in Oct 2024). This recovers genuine 2–3-minute Shorts the old
  duration-only heuristic missed, while refusing to trust the hashtag on
  multi-hour vertical karaoke lives that use it purely for feed reach. The song
  hub's pinned originals now respect the same Shorts/karaoke view filter, so a
  `#shorts` promo clip tagged `original` no longer leaks into the default view.
- **Stat-row icons** (#165, #166) — the views/likes/comments row now renders
  inline SVG glyphs (inheriting the muted text color) instead of platform-
  dependent full-color emoji.

## [1.12.0] - 2026-07-05

**Collaboration accuracy** (Epic #142) — the Collaboration Orbit and every
collab-derived metric now rest on cleaner data. Collab-vs-solo is auto-inferred
from stream metadata, and cover/dance videos that merely **credit an absent
original artist** ("踊ってみた … by Mori Calliope", "ビビデバ / 星街すいせい covered
by ねね") were being mislabeled as collaborations — injecting *phantom edges* into
the Orbit, the cross-branch matrix, and per-talent collab counts alike. Because
the error lives in `streams.kind`/`stream_participants`, this release fixes it at
the **data layer** so all three consumers are corrected at once, not just the
render path: a deterministic, high-precision "decollab" filter that strips those
phantom source-artist credits while protecting genuine duet / unit / group covers,
a reversible repair for rows already persisted, description capture for future
auditability, and an honest "estimated" caveat on the Orbit itself.

> **Migration:** this release adds `drizzle/0017_right_nightcrawler.sql` (nullable
> `streams.description`). Apply it to Neon (`db:migrate:prod`) as part of the
> deploy. **After deploy**, run the one-off repair against production to correct
> existing rows — `npx tsx src/scripts/repair-collab.ts --env .env.production`
> (dry-run, review the emitted plan JSON) then re-run with `--apply`.

### Added

- **Deterministic decollab filter** (`src/ingestion/_decollab.ts`, #143, #147). A
  pure, high-precision module that removes a co-participant only when a cover/dance
  title **credits their name in isolation** — with no duet marker and not adjacent
  (via performer-list connectors like `・`, `＆`, `/`, "covered by") to any other
  roster name. Genuine duet, unit ("miComet"), and group ("covered by 0期生")
  covers survive; ambiguous nickname credits are kept (under-repair by design).
  Runs as a safety net inside `buildStreamCandidate` on both ingestion paths.
- **Collab-data repair script** (`src/scripts/repair-collab.ts`, #144, #148).
  Dry-run by default; `--apply` writes in a single transaction (delete phantom
  `stream_participants` rows, demote host-only streams to `kind = 'solo'`).
  Idempotent, and always emits a timestamped JSON plan as the audit trail and
  reversal data. On the production-equivalent dataset it planned **141 repairs
  (137 → solo, 142 phantom edges)** with zero false repairs in review.
- **`streams.description` audit column** (migration 0017, #145, #149). The raw
  YouTube description — the evidence behind each participant/kind decision — is now
  captured at ingestion for auditability. Audit-only: nullable, going-forward, and
  never read by the dashboard.
- **"Estimated" caveat on the Collaboration Orbit** (#146, #150). An always-visible
  caption (EN + JA) noting the network is auto-inferred from stream metadata, so
  the caveat is honest and reachable by assistive tech rather than hidden in the
  legend tooltip.

### Changed

- **Gemini extraction prompt** now instructs the model to exclude a talent who is
  named only as the source artist of a cover/dance but does not appear (#147).
- **`getStreams`** excludes the audit-only `description` (alongside `raw_tags`)
  from the read/prerender query, keeping audit columns off the hot path and
  decoupling a deploy from its migration landing first (#149).

## [1.11.0] - 2026-06-21

**"The Time Machine"** (Epic #131) — Time-Series Dashboard Wave 3 and the grand
finale of the analytics arc. Where "The Pulse" measured *current* momentum and
"The Oracle" reasoned about the *past and future*, "The Time Machine" lets fans
**replay history itself**: a per-talent **Resonance Replay** that animates how a
channel's top videos rose and overtook one another over time, annotated with the
story beats — the moments a video's comment section suddenly caught fire. As ever,
all heavy lifting happens off the request path: a pure, unit-tested `_replay.ts`
module computed by the nightly `refresh-analytics.ts`, persisted to Neon and read
through the `'use cache'` layer with **zero** request-path computation. The UI
honors the bundle-budget and accessibility commitments from earlier waves — the
animated race renders on a hand-rolled `<canvas>` (no charting vendor), and a
fully static, zero-JavaScript fallback serves reduced-motion and no-JS readers.

> **Migration:** this release adds `drizzle/0016_acoustic_carmella_unuscione.sql`
> (`talent_replay` per-talent table). Apply it to Neon (`db:migrate:prod`) as part
> of the deploy; the nightly `refresh-analytics.yml` job populates it.

### Added

- **Resonance Replay backend engine** (`src/scripts/_replay.ts`, #133, #138). A
  pure, null-safe module that turns each talent's `video_stats_history` into a
  compact replay payload: an **even-grid downsample** with carry-forward (capped at
  **60 frames** so the client reconstructs frame times without bloating the row),
  plus **comment-velocity chapter detection** that flags story beats where comment
  activity spiked, using **dual thresholds** (≥ 5× the rolling median *and* an
  absolute ≥ 10 comments/day floor) gated by a **global 14-day cooldown** so a
  single hot streak yields one chapter, not a cluster. Persisted to the new
  per-talent `talent_replay` table (migration 0016) and read via `getTalentReplay`,
  tagged with both the analytics and per-talent cache tags. Backed by a unit-test
  fixture (`_replay.test.ts`).
- **Resonance Replay UI — native Canvas bar-chart race** (#134, #139). A
  bar-chart-race that animates the top videos overtaking one another, rendered on a
  native `<canvas>` driven by `requestAnimationFrame` — **no charting vendor in the
  bundle** — paired with a scrubbable, pure-SVG **chapter timeline** that lets fans
  jump to each detected story beat. A pure, null-safe `replay-model.ts` reconstructs
  frame state from the compact payload (covered by a 27-case test suite). Mounted at
  the top of the talent analytics page.
- **Zero-JS / reduced-motion static fallback** (`ReplayStatic.tsx`, #134, #139).
  For readers without JavaScript or with `prefers-reduced-motion`, the replay
  degrades to a fully static, server-rendered snapshot of the final standings and
  chapter list — no animation, no client cost, same information.

### Changed

- **Storybook coverage is now a hard self-review gate** (#135, #136). The mandatory
  story-coverage rule was promoted from `docs/UI_SPEC.md` into the normative
  `docs/WORKFLOW_RULES.md` self-review checklist (every new/changed component ships
  a `*.stories.tsx` covering populated, empty, and edge-case states), and the
  v1.9.0 / v1.10.0 components were backfilled with stories (`Comeback`,
  `CrystalBall`, `DevotionMeter`, `FandomPulse`, `NowRising`) to bring the suite
  green under the enforced `npm run test:stories` gate.

### Tooling & CI

- **Resonance Replay performance spike** (`docs/spikes/resonance_replay_perf.md`,
  #132, #137). A throwaway benchmark that decided the rendering strategy before any
  feature code: a charting-library surface measured **~95 KB gzipped and ~7× slower
  per frame** than a hand-rolled `<canvas>` (~2 KB, zero vendor), so the race ships
  on native canvas + `requestAnimationFrame`. The spike sandbox was removed once the
  decision was recorded.

## [1.10.0] - 2026-06-21

**"The Oracle"** (Epic #122) — Time-Series Dashboard Wave 2, the smart-inference
layer on top of the v1.9.0 velocity engine. Where "The Pulse" measured *current*
momentum, "The Oracle" reasons about the *past and future*: it flags older videos
that are mysteriously resurging, and it projects per-video milestone ETAs as
honest **ranges** rather than false-precise dates. A detachable third child adds
channel-level metadata ingestion to unlock future channel milestones. Every
feature follows the established nightly-rollup pattern — pure, unit-tested `_*.ts`
modules computed by `refresh-analytics.ts`, persisted to Neon and read through the
`'use cache'` layer with **zero** request-path computation. True to the no-shaming
and honesty principles, predictions are suppressed for plateaued videos and carry
truthful confidence bands; no "ticking"/"right now" copy appears anywhere.

> **Migration:** this release adds `drizzle/0015_dear_justin_hammer.sql`
> (`channel_stats_history` append-only table). Apply it to Neon
> (`db:migrate:prod`) as part of the deploy; the channel sweep populates it.

### Added

- **"The Comeback" sleeper-hit detector** (`src/scripts/_comeback.ts`, #123, #126).
  An anomaly detector that surfaces resurfacing older videos ("why is everyone
  watching this 2021 karaoke again?") from `video_stats_history`. Tuned to keep
  false positives down with **dual relative + absolute thresholds** plus
  **comment-velocity** as a confirming signal, backed by a unit-test fixture. Runs
  in the nightly rollup; results read cached + tagged.
- **"Crystal Ball" per-video milestone ETA countdowns** (`src/scripts/_prediction.ts`,
  #124, #127). A "Road to 1M views" forecast built from a **linear-fit (OLS)
  extrapolation** over each video's recent history. Honesty guardrails are
  first-class: predictions are emitted as **ranges, not exact dates** (a margin
  floor prevents false precision), and are **suppressed for plateaued videos** via
  explicit confidence gates, so the feature stays silent rather than guessing.
- **Channel-level metadata ingestion** (`channels.list`, #125, #128). A new
  delta-on-change channel sweep that batches `channels.list` (1 quota unit/call,
  ≤50 ids) and appends a row to the new `channel_stats_history` table **only when**
  view/subscriber/video counts change (`channelStatsChanged`), keeping the
  append-only table bounded. Null-safe for hidden subscriber counts (a hidden
  count is `null` and never produces a spurious history row). Channel ids come from
  `talents.youtube_channel_id`; this unlocks channel-level milestones
  ("Road to 100M channel views") in a later wave.

## [1.9.0] - 2026-06-18

**"The Pulse"** (Epic #109) — Time-Series Dashboard Wave 1. The first wave of
momentum-aware analytics built on the unlocked `video_stats_history`. A shared
per-video **velocity** primitive feeds three fan-facing features — *Now Rising*,
*Devotion Index*, *Fandom Pulse* — plus nightly cache invalidation so the new
snapshots actually reach readers. Every feature follows the established
nightly-rollup pattern: pure `_*.ts` modules computed by `refresh-analytics.ts`,
persisted to Neon, read through the `'use cache'` layer with **zero** YouTube API
calls and no request-path computation. True to the no-shaming principle, ranking
is by distribution *shape* (scale-invariant z-scores), not raw view counts, and
no "realtime"/"ticking" copy is used anywhere.

> **Migration:** this release adds `drizzle/0014_foamy_ultimates.sql`
> (`talent_devotion` table). Apply it to Neon (`db:migrate:prod`) as part of the
> deploy; the nightly `refresh-analytics.yml` job populates it.

### Added

- **Per-video velocity primitive** (`src/scripts/_velocity.ts`, #110, #115). The
  shared building block that derives a per-video views-per-day velocity from
  `video_stats_history`, clustering by sweep-batch `captured_at` (which drifts
  per batch) rather than bucketing on exact-equality timestamps. Blocks and feeds
  Now Rising and Fandom Pulse.
- **"Now Rising" velocity board** (#111, #117). Surfaces videos with the strongest
  current momentum, ranked by a **scale-invariant z-score** over the velocity
  distribution so a smaller channel's genuine surge can out-rank a large channel's
  baseline (no-shaming by design). Nightly `now_rising` snapshot →
  `'use cache'` read → heavy-free `NowRising` component on the analytics index.
- **"Devotion Index" (愛され度) engagement meter** (#112, #118). A **NULL-safe**
  engagement meter splitting fan devotion into *warmth* (likes density) and
  *conversation* (comments density), tolerant of hidden like/comment counts
  (sample sizes tracked separately). Per-talent rollups land in a dedicated,
  `talentId`-scoped `talent_devotion` table (migration 0014) rather than a coarse
  snapshot key; rendered by the `DevotionMeter` component on talent pages.
- **"Fandom Pulse" roster heartbeat** (#113, #119). A roster-wide collective
  energy snapshot (`fandom_pulse`) built on the velocity primitive, with each
  talent's trend derived from the already-loaded growth series (no second history
  read). Rendered by the `FandomPulse` component.
- **Nightly analytics cache revalidation** (#114, #119). A new
  `/api/revalidate-analytics` route handler that calls
  `revalidateTag(ANALYTICS_TAG)`; the nightly `refresh-analytics.ts` POSTs to it
  after the rollups complete (since `revalidateTag` is server-only and cannot be
  invoked from the script directly), so freshly-computed snapshots are served on
  the next request instead of waiting out the cache TTL.
- **Dashboard ideation & roadmap docs** (#116) tracking the Phase 1–3 planning
  trilogy under `docs/planning/`.

## [1.8.0] - 2026-06-17

A CI/automation release: a new weekly tag-normalization batch, a reliability +
performance fix to the metrics sweep, and scheduler cadence tuning to fit the
GitHub **Free** Actions-minute budget. No application, schema, or page-rendering
changes.

### Added

- **Weekly tag-normalization batch** (#103, #104). The deep tag normalization in
  `src/scripts/normalize-tags.ts` (folding spelling variants — `マイクラ` /
  `マインクラフト` → `Minecraft`, width/casing `ＷＮＦ` → `WNF` — and turning recurring
  `【…】` series into tags) previously ran only as a manual local CLI, so topical
  sub-tags re-fragmented as the LLM ingested new streams. A new `normalize-tags.yml`
  workflow now runs it every Sunday 02:00 UTC (no YouTube key, `PROD_POSTGRES_URL`
  only), mirroring `refresh-analytics.yml`. The script is non-destructive and
  idempotent (rebuilds `tags` from `raw_tags`); a `workflow_dispatch` `dry_run`
  input runs `--dry-run` for a safe verification before the schedule takes over.

### Changed

- **Metrics sweep is now concurrent and staleness-ordered** (#105, #106).
  `refresh-metrics.ts` processed ~90k streams / ~1,806 batches sequentially in
  `ORDER BY id`, which took ~30 min and was cancelled at the 30-min job timeout —
  and because the order was deterministic from the head, the tail of the roster
  never received metrics. It now processes batches with bounded concurrency
  (`METRICS_CONCURRENCY`, default 8) via a shared-cursor worker pool (~5 min full
  sweep; batches partition the id space so concurrent persists touch disjoint
  rows), and orders ids by staleness (`video_stats.fetched_at ASC NULLS FIRST`) so
  a capped or quota-aborted run still advances toward full coverage. The
  hard-quota abort and threshold-breach exit codes are preserved.
- **Scheduler cadences tuned for the GitHub Free Actions-minute budget**
  (2,000 min/month) (#106). `refresh-metrics.yml` `0 */6` → `0 */12` (every 12h;
  ~300 min/month) and `incremental-ingest.yml` `*/20` → `0 */2` (every 2h; GitHub
  already throttled the `*/20` schedule to ~16×/day, so this bounds the budget at
  ~1,080 min/month with ≤2-hour discovery latency). The metrics quota cost is
  unchanged (per call, not per second). Docs (README, ARCHITECTURE,
  YOUTUBE_ANALYTICS_SPEC, YOUTUBE_API_RULES, incremental-ingestion-design) updated
  to match.

## [1.7.1] - 2026-06-17

A CI-only patch release. No application, schema, or YouTube-API changes.

### Fixed

- **Scheduled checkout jobs could not clone the private repo** (#99, #100). The
  **Refresh metrics**, **Refresh analytics**, and **Catch-up sweep** workflows
  set `permissions: {}` at the workflow level, which sets every `GITHUB_TOKEN`
  scope to `none` — including `contents: read`. On a private repository
  `actions/checkout` cannot clone without `contents: read`, and GitHub masks the
  403 as a `404 "Repository not found"`, so all three failed at the checkout step
  on every scheduled run since they began firing from `main`
  (`Incremental ingest` was unaffected — it does no checkout). Each checkout job
  now declares job-level `permissions: { contents: read }`, keeping the deny-all
  workflow-level default (least privilege) and mirroring the existing
  `actions: read` override on `catchup-sweep.yml`'s `scheduler-liveness` job.

## [1.7.0] - 2026-06-14

The **frontend structure, branding & SEO/AIO** release. A structural UI refactor
(a shared `components/ui` primitive layer plus `src/utils` / `src/hooks`) underpins
a mobile-first (SP) responsiveness pass and an accessible header, and HoloSphere
gains a real brand identity (SVG logo, generated icons, Open Graph cards) and full
search/AI-engine optimization (global metadata, dynamic sitemap, `robots`, and
`WebSite` JSON-LD), built on **Next.js 16 App Router conventions** (Metadata API +
file-based `icon` / `opengraph-image` / `sitemap` / `robots`, no legacy `<Head>`).
No backend, schema, or YouTube-API changes — pages still read **only** the
database, and the large data-viz client leaves are reused as-is.

### Added

- **UI primitive layer** (#91, #92). New Server-Component primitives in
  `src/components/ui/` — `PageContainer`, `PageHeader`, `Card`, `DashboardCard`
  (wrapping the existing `InfoTooltip`), `Badge`, `Button` — standardize the
  Tailwind shell once and collapse the duplicated `<main>` shell (4×), card
  surface (6×), and card-header block (~17×). Backed by a pure, unit-tested
  `src/utils/` (`cn`, `formatMinutes`, `fillTemplate` — previously defined
  identically twice, `withLocale` / `setLocaleCookie`) and a
  `src/hooks/useHeaderMenu.ts` disclosure hook. Each primitive ships with
  `.test.tsx` + `.stories.tsx`.
- **Accessible mobile header / hamburger menu** (#91, #92). `SiteNav` is split
  into `NavBrand` / `NavLinks` / `LocaleSwitch` + a thin client orchestrator.
  Below `md` the bar shows only the brand + a hamburger that opens an accessible
  disclosure panel (`aria-expanded` / `aria-controls`, Escape-to-close,
  auto-close on route change); at `md`+ the full inline bar returns. A localized
  `nav.menu` label is added, and the desktop bar keeps the unique test ids.
- **Branding assets** (#95, #96). A reusable pure-SVG `components/ui/Logo`
  (orbit/sphere mark + two-tone `Holo`/`Sphere` wordmark) shared by `NavBrand`
  and the layout's Suspense fallback; `icon.tsx` / `apple-icon.tsx` favicon +
  Apple touch icon generated with `next/og` (the default Create-Next-App
  `favicon.ico` is removed); and branded 1200×630 root share cards
  (`opengraph-image.tsx` / `twitter-image.tsx`) via a shared `src/og/root-card`
  renderer, with the milestone route's Google-Font loader extracted to
  `src/og/fonts` and reused.
- **Global metadata & social cards** (#95, #96). The locale-segmented root layout
  now sets `metadataBase`, a title **template** (`%s — HoloSphere`), description,
  keywords, authors, `formatDetection`, `robots` (index/follow + googleBot),
  `appleWebApp`, and brand-level `openGraph` / `twitter` (`summary_large_image`)
  fields; per-page `og:title` / `og:description` auto-derive and talent pages keep
  their per-milestone OG card.
- **SEO / AIO crawlability** (#95, #96). A dynamic `sitemap.ts` (home +
  `/analytics` + every `/analytics/[talentId]`, **both locales** with `en` / `ja`
  / `x-default` hreflang alternates — 152 URLs — sourced from the cached
  `getTalents()`, no request-path fetching), a `robots.ts` (allow `/`, disallow
  `/api/` + `/storybook`, link the sitemap), and `WebSite` JSON-LD injected into
  the root layout.

### Fixed

- **Mobile (SP) layout & overflow pass** (#91, #92). The talent `<main>` (and its
  Suspense fallback) and `analytics/loading.tsx` route through `PageContainer` so
  mobile padding is a consistent `px-4` with no skeleton→page shift; dashboard
  grids get an explicit mobile `grid-cols-1` (`minmax(0,1fr)`) so a wide viz child
  can no longer stretch the single column past the viewport; and `globals.css`
  clamps visually-hidden `<table>.sr-only` / `<caption>`, which ignored Tailwind's
  `width:1px` and added horizontal overflow (kept in the a11y tree, not
  `display:none`).
- **Analytics horizontal scroll from screen-reader tables** (#93, #94). On SP
  (~375px) both Analytics pages scrolled sideways because each chart's backing
  `<table className="sr-only">` uses `display:table`, whose auto-layout treats
  `width:1px` as a minimum and grows (with inherited `white-space:nowrap`) to its
  full intrinsic width, inflating `document.scrollWidth`. A new `VisuallyHidden`
  primitive wraps the table in a `<div>` (which honors `width:1px` and clips the
  inner table), applied to all six chart data tables — fixing the overflow at the
  source with no `overflow-x-hidden` band-aid and the screen-reader tables intact.

## [1.6.0] - 2026-06-14

The **Frontend UI & Visualization** epic (#75, `docs/UI_SPEC.md`, spec §7) — the
fan-facing surfacing of the v1.3.0–v1.5.0 analytics pipeline across all four
phases. Every chart reads **only** the database (the nightly `analytics_snapshots`
/ `talent_terms` / `talent_milestones` / `video_stats` tables); no new request-path
fetching or YouTube quota is introduced. The design throughout is **celebratory,
never comparative** (no-shaming rule) — achievements are framed as a talent's own
bests, not rankings against peers. Also bundles the operator sync chore for the
new analytics tables and a data-quality dictionary pass.

### Added

- **UI Phase 1 — Trophy Case & Word Cloud** on the Talent Detail ("oshi") page
  (Persona A, #77). A Trophy Case surfaces each talent's `talent_milestones`
  (most-viewed stream, Nth-game-stream thresholds) as celebratory cards, and a
  Word Cloud renders that talent's top `talent_terms` title frequencies, sized by
  count and locale-aware.
- **UI Phase 2 — Macro Dashboard** (Persona B, #81). A snapshot **Activity
  Heatmap** (day-of-week × hour, JST) and an **Engagement-by-tag** view, both read
  from the `analytics_snapshots` (`activity_heatmap`, `tag_engagement`) table.
  Associations are presented as associations, never causation.
- **UI Phase 3 — Growth & Trend Charts** (Persona B, #83), built on **Recharts**
  and **desktop-only** to protect the mobile bundle. A pure `growth.ts` series
  builder feeds a scoped `getTalentGrowth` read; the Recharts components load
  client-side via a `matchMedia` loader → `next/dynamic({ ssr: false })` so the
  charting library never ships in the server payload or to small screens.
- **UI Phase 4 — Mobile sparkline, OG image & sharing** (#85). A pure
  `sparkline.ts` powers a **zero-JS `GrowthSparkline`** (`lg:hidden`) so mobile
  gets a lightweight growth glance without Recharts. **Dynamic Open Graph
  milestone images** are generated at `/api/og/milestone` via `next/og` with a
  runtime-subsetted Noto Sans JP font; OG metadata is wired through a shared
  `site.ts` / `metadataBase`, and the Trophy Case gains a **Share** button for
  virality.

### Changed

- **Data quality — term normalization & localization** (#87). Expanded the tag
  synonym seed so more spelling/game-title variants collapse to their canonical
  tag (improving Engagement-by-tag and Word Cloud grouping), and corrected the
  Japanese localization of **Gigi Murin**'s `name_jp`.
- **Operator sync (`copy-local-to-prod`)** (#79) extended to cover the v1.4.0 /
  v1.5.0 analytics tables (`video_stats_history`, `talent_terms`,
  `talent_milestones`, `analytics_snapshots`) so the locally-computed derived data
  can be copied to production.

## [1.5.0] - 2026-06-14

The complete Phase 1–3 analytics **data pipeline** backend
(`docs/YOUTUBE_ANALYTICS_SPEC.md` §3–5, epic #55). Three new derived-data tables
are computed nightly **off the request path with zero YouTube API cost** — every
input (`streams.title`, `streams.tags`, `streams.started_at`, `video_stats`) is
already in the database. A single new GitHub Actions cron
(`.github/workflows/refresh-analytics.yml`, `30 0 * * *`, `PROD_POSTGRES_URL`
only — no YouTube key) runs one `src/scripts/refresh-analytics.ts` driver that
folds all three outputs in **one keyset scan over `streams`**. Pages continue to
read only the database. Frontend visualization of these tables is a separate
epic (spec §7) and is intentionally out of scope here.

### Added

- **Phase 1-2 — per-talent title-term frequencies** (`talent_terms`, migration
  `0011`; spec §3.4 / §4.3 / §5.2). New table (`talent_id`, `term`, `lang`,
  `count`; PK `(talent_id, term)`; talent index) holding each talent's **top-50**
  title terms, rebuilt per run via **delete-then-insert in a transaction**
  (idempotent). Extraction (`src/scripts/_terms.ts`, pure + unit-tested) NFKC-
  normalizes, lower-cases Latin, strips URLs / `#hashtags` / `【bracket】`
  segments / emoji, then segments by script run — CJK via the built-in
  `Intl.Segmenter('ja', { granularity: 'word' })` (handles spaceless Japanese),
  EN/ID by word boundary — with **no heavy NLP dependency** (no kuromoji/MeCab).
  Curated EN/ID/JA stopwords, pure numbers, and single characters are filtered;
  `lang` is assigned by script, with Latin EN-vs-ID disambiguated by the host
  talent's hololive branch.
- **Phase 2 — milestone / personal-bests detection** (`talent_milestones`,
  migration `0012`; spec §3.5 / §4.4 / §5.2). New table (`talent_id`, `kind`,
  `label`, `stream_id` FK→`streams` `ON DELETE SET NULL`, `value` bigint,
  `achieved_at`, `computed_at`; PK `(talent_id, kind)` = one current row per kind
  per talent; talent index). Achievements are **celebratory, never comparative**
  (design principle 3). Pure logic (`src/scripts/_milestones.ts`, unit-tested)
  computes two kinds: `most_viewed_stream` (the talent's hosted stream with the
  absolute highest view count — **hidden/null counts excluded, never coerced to
  0**) and `nth_game_stream` (the highest "Nth stream of a game" threshold
  crossed — `[10, 25, 50, 100, 200, 300, …]` — for a curated major-game allowlist,
  e.g. "300th Minecraft stream"; the achieving stream is the Nth chronologically
  with deterministic tie-breaks so re-runs are stable). Persisted via UPSERT on
  the PK.
- **Phase 3 — curated macro association snapshots** (`analytics_snapshots`,
  migration `0013`; spec §3.6 / §4.5 / §5.2). New keyed-JSONB table (`key` PK,
  `payload` jsonb, `computed_at`) holding a small, **defensible** set of
  whole-dataset associations — deliberately **not** an open correlation matrix
  (avoids spurious correlations / implied causation), presented as *associations,
  never causation*. Pure logic (`src/scripts/_associations.ts`, unit-tested)
  writes two keys via UPSERT:
  - `tag_engagement` — tag/game → **median engagement density**
    (`(likes+comments)/views`), computed **null/zero-safe** (both counts present
    **and** views > 0, else `null` — never coerced to 0) with NFKC tag folding and
    a **minimum-sample-size gate** that suppresses tiny-sample noise.
  - `activity_heatmap` — day-of-week × hour stream-activity volume, bucketed in
    **JST via the built-in `Intl.DateTimeFormat`** so the result is independent of
    the process timezone (CI=UTC and a local laptop bucket identically); payload
    carries `byDayOfWeek[7]`, `byHour[24]`, and the full `grid[7][24]` with
    reconciling marginals.

### Changed

- **`src/scripts/refresh-analytics.ts`** now folds all three Phase 1–3 outputs in
  a **single keyset scan** over `streams` (LEFT JOIN `video_stats`, carrying
  `started_at` / `tags` / `like_count` / `comment_count` alongside `view_count`) —
  no extra scans or round-trips as each phase landed — accumulating bounded,
  flat-memory state and persisting each table idempotently (delete-then-insert for
  terms; PK UPSERT for milestones and snapshots).
- **`.github/workflows/refresh-analytics.yml`** — the nightly job's header and
  step names track the three outputs it now produces; schedule (`30 0 * * *`,
  staggered 30 min after the 00:00 metrics sweep) and secret surface
  (`PROD_POSTGRES_URL` only) are unchanged. Scheduled workflows fire only from the
  default branch, so this cron begins accumulating data once this release reaches
  `main`.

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

[Unreleased]: https://github.com/shun2218-dev/holosphere/compare/v1.28.0...HEAD
[1.28.0]: https://github.com/shun2218-dev/holosphere/compare/v1.27.0...v1.28.0
[1.27.0]: https://github.com/shun2218-dev/holosphere/compare/v1.26.0...v1.27.0
[1.26.0]: https://github.com/shun2218-dev/holosphere/releases/tag/v1.26.0
[1.25.0]: https://github.com/shun2218-dev/holosphere/releases/tag/v1.25.0
[1.24.0]: https://github.com/shun2218-dev/holosphere/releases/tag/v1.24.0
[1.23.0]: https://github.com/shun2218-dev/holosphere/releases/tag/v1.23.0
[1.22.0]: https://github.com/shun2218-dev/holosphere/releases/tag/v1.22.0
[1.21.0]: https://github.com/shun2218-dev/holosphere/releases/tag/v1.21.0
[1.20.1]: https://github.com/shun2218-dev/holosphere/releases/tag/v1.20.1
[1.20.0]: https://github.com/shun2218-dev/holosphere/releases/tag/v1.20.0
[1.19.1]: https://github.com/shun2218-dev/holosphere/releases/tag/v1.19.1
[1.19.0]: https://github.com/shun2218-dev/holosphere/releases/tag/v1.19.0
[1.18.1]: https://github.com/shun2218-dev/holosphere/releases/tag/v1.18.1
[1.18.0]: https://github.com/shun2218-dev/holosphere/releases/tag/v1.18.0
[1.17.0]: https://github.com/shun2218-dev/holosphere/releases/tag/v1.17.0
[1.16.0]: https://github.com/shun2218-dev/holosphere/releases/tag/v1.16.0
[1.15.1]: https://github.com/shun2218-dev/holosphere/releases/tag/v1.15.1
[1.15.0]: https://github.com/shun2218-dev/holosphere/releases/tag/v1.15.0
[1.14.0]: https://github.com/shun2218-dev/holosphere/releases/tag/v1.14.0
[1.13.0]: https://github.com/shun2218-dev/holosphere/releases/tag/v1.13.0
[1.12.0]: https://github.com/shun2218-dev/holosphere/releases/tag/v1.12.0
[1.11.0]: https://github.com/shun2218-dev/holosphere/releases/tag/v1.11.0
[1.10.0]: https://github.com/shun2218-dev/holosphere/releases/tag/v1.10.0
[1.9.0]: https://github.com/shun2218-dev/holosphere/releases/tag/v1.9.0
[1.8.0]: https://github.com/shun2218-dev/holosphere/releases/tag/v1.8.0
[1.7.1]: https://github.com/shun2218-dev/holosphere/releases/tag/v1.7.1
[1.7.0]: https://github.com/shun2218-dev/holosphere/releases/tag/v1.7.0
[1.6.0]: https://github.com/shun2218-dev/holosphere/releases/tag/v1.6.0
[1.5.0]: https://github.com/shun2218-dev/holosphere/releases/tag/v1.5.0
[1.4.0]: https://github.com/shun2218-dev/holosphere/releases/tag/v1.4.0
[1.3.0]: https://github.com/shun2218-dev/holosphere/releases/tag/v1.3.0
[1.2.0]: https://github.com/shun2218-dev/holosphere/releases/tag/v1.2.0
[1.1.0]: https://github.com/shun2218-dev/holosphere/releases/tag/v1.1.0
[1.0.2]: https://github.com/shun2218-dev/holosphere/releases/tag/v1.0.2
[1.0.1]: https://github.com/shun2218-dev/holosphere/releases/tag/v1.0.1
[1.0.0]: https://github.com/shun2218-dev/holosphere/releases/tag/v1.0.0

# HoloSphere — Frontend UI & Visualization Spec

_Status: normative spec (design only) · Audience: contributors (human + AI agents) · Last updated: 2026-12-02 · Tracks: [#75](https://github.com/shun2218-dev/holosphere/issues/75)_

This document specifies **how the analytics data shipped by the data pipeline epic
([#55](https://github.com/shun2218-dev/holosphere/issues/55), released in v1.5.0) is
presented to users.** The data now accumulates in `video_stats_history`,
`talent_milestones`, and `analytics_snapshots`; this spec defines the components that turn
those tables into the two persona experiences in [`docs/UX_STRATEGY.md`](./UX_STRATEGY.md).

> **Status (v1.20.0).** The components in §3 have shipped, and #75 is closed. §1–§5 have
> been updated for the current URLs and data sources. §6–§8 record the original plan.
>
> **Original scope.** This is a *specification*. It introduces **no application code, no components,
> and no API routes** — every snippet below is **illustrative** and marks the shape a
> follow-up child issue will implement. Implementation is split into phased child issues
> (see §6), each `Part of #75`.

It is governed by — and must not contradict — these normative documents:

- [`docs/UX_STRATEGY.md`](./UX_STRATEGY.md) — the two personas, journey map, and the
  "respect the oshi" design principles.
- [`docs/YOUTUBE_ANALYTICS_SPEC.md`](./YOUTUBE_ANALYTICS_SPEC.md) — the data contracts this
  UI consumes (it explicitly carves the consuming visualizations out as "separate frontend
  epics", §7), and the **no-shaming / no-ranking** guardrail (principle 3 / R4).
- [`docs/ARCHITECTURE.md`](./ARCHITECTURE.md) §3–4 — never derive over the whole dataset on
  render; use the per-talent scoped cache.
- [`docs/visualizations.md`](./visualizations.md) — the existing **pure `src/domain/`
  builder + thin component** pattern every new visualization extends.
- [`docs/OOUI_MODEL.md`](./OOUI_MODEL.md) — the **object model and view matrix**: which
  objects exist, which views each gets, and the naming every component follows.

Contents:

1. [Design principles (inherited)](#1-design-principles-inherited)
2. [Target audiences](#2-target-audiences)
3. [Component → data mapping](#3-component--data-mapping)
4. [Technical stack](#4-technical-stack)
5. [Read-layer plan](#5-read-layer-plan)
6. [Phasing & child issues](#6-phasing--child-issues)
7. [Risks & open questions](#7-risks--open-questions)
8. [Acceptance checklist](#8-acceptance-checklist)

---

## 1. Design principles (inherited)

Every UI decision below is constrained by five principles carried over from the UX and
analytics specs. They are not negotiable; a component that violates one is wrong.

1. **No shaming, no ranking.** Lead with **normalized rates** (engagement density) and
   **celebratory milestones**, never raw-count cross-talent leaderboards by default
   (`UX_STRATEGY.md` §1, `YOUTUBE_ANALYTICS_SPEC.md` principle 3 / R4). A talent is measured
   against **their own history**, never against another talent. Any cross-talent raw-count
   view is **opt-in**, never the default surface. Macro figures are framed as
   **associations, never causation** (R5).
2. **Glanceable first, deep on demand.** Lead with one clear insight; let curious users
   drill down. Most sessions are short and mobile (Persona A).
3. **Truthful data.** Always surface provenance — `fetched_at` (`video_stats`) or
   `computed_at` (`analytics_snapshots`) as **"data as of …"**. Never imply real-time
   precision we don't have. A metric whose inputs are null renders as **"—"**, never `0`
   (`0` is a real value that would lie — `YOUTUBE_ANALYTICS_SPEC.md` §3).
   Short counts (`formatCount`, #546) are **cut off, never rounded up**, so nothing reads as
   a milestone it hasn't reached: 1億9,600万 is `1.96億`, not `2億`. 億 and B have up to two
   decimals; 万, K and M have one below 100 of the unit and none from there. Zeros at the
   end are dropped (`2億`). Only two are rounded up (`formatCountUp`), because a lower
   number would be untrue: what is left before a milestone, and "N or fewer"
   (「ふだんは1.3万以下」 for 12,345). An "at least N" is cut off.
4. **Discovery through connection.** Every chart offers a path to "who else?" / "what
   next?" — consistent **drill-in to a talent** from every Persona B view.
5. **Reuse, don't reinvent.** Aggregation + geometry live in pure, framework-free
   `src/domain/` builders (unit-testable); components only render their output
   (`docs/visualizations.md`). Reads go through the `use cache` layer in `src/db/queries.ts`;
   **never fetch or derive whole-dataset on the request path** (`ARCHITECTURE.md` §3).

### 1.0 Jumps inside a page (#548)

- Every link to a section of the page it is on scrolls there smoothly. Use
  `SectionLink`, never a bare `<a href="#…">` or Next's `Link`.
- At once with `prefers-reduced-motion: reduce`. Going to another page, back, forward,
  reload and moving the focus are always at once, so never set `scroll-behavior` in CSS.
- The section stops below anything stuck to the top: set `scroll-padding-top` for the
  page (`globals.css`) instead of working out an offset.
- The address gets the hash, and the keyboard goes on from the section, with no ring
  around it.

### 1.0.1 The top of a list page (#641)

Every list page starts the same way: a row with the title, then the search, the filters and
the list. All are as wide as the page (40px from the window's edges at 1280px, 20px on a
phone), and at the same heights on every page.

- **`PageHeader`** is the row: the page's only `<h1>` (56px on 68, 34 on 46 on a phone) and the
  view switch at the right end. The switch goes to a second row when it doesn't fit. The lists'
  titles start at one height; a page inside a list has its `Breadcrumb` in the space above the
  title, which is 8px lower. A line of introduction can go under the row.
- **`SongRow`** (#652) is one song in a list: a 16:9 picture (112px wide, 96 on a phone), its name on
  up to two lines, and what is known of it. A line above each row, no box and no place number. The
  picture is the one at the top of the song's page (`pickSongHero`; `/music/songs` has last night's); a Short's vertical picture is
  zoomed to fill the box. `/music/songs` has three columns (two from `md`, one on a phone), and
  `SongBoard` uses the same row for the two lists under `/music`'s videos.
- **`Breadcrumb`** (#701) is on every page below a list, and not on home or the lists in the nav. It
  is the first thing under the nav, at the page's left edge, 20px high (36px from `md`), before any
  picture. Steps above the page are white and underlined; the page itself is muted. It keeps to one
  line: the page's own name is cut first, then a parent's name, never home or the list.
- **`SectionTitle`** is the title of the four main sections (#650): Music, Talents, Lives and Tags,
  in Archivo at its widest (`wdth` 125, weight 600, 54px, 33 on a phone). The Japanese site has its
  own word small beside it, 「Music 歌」, in the same `<h1>`, with `lang="en"` on the English
  one. Archivo is only for these four. Tags' and branches' names stay in the site's font. The font
  is loaded in `SectionTitle.tsx`, so only these pages preload it: don't import that file in a
  component that other pages use. `WIDTHS` there is each word's width, so nothing beside it moves when
  the font comes; measure again if a word or the font changes. The font is a 4 KB file in the
  repository (`src/components/ui/fonts/`) with only the letters A–Z and a–z.
- **`ListCount`** says how many things a list has and their order, right above the list:
  「2,380本　新しい順」. It follows the filters and isn't there for an empty list.
- **`ViewSwitch`** is the only view switch: a 46px square frame with the chosen view filled in
  the accent. Each view is a link with its own address, as a word or as an icon with a name.
  The views of an object share its title: the switch says which one is shown.
- The spaces and widths are in `list-page.ts`. Don't set them on a page.
- **`/music`** has the count of videos below the filters. After a search it is in the heading of
  the results instead, because the song that was found comes first. `/music/songs` counts songs.
- **`/talents`** has 一覧, アクティビティ and コラボ, in that order. A unit (`?group=`) has its name as
  the heading below. Activity's text stays 1080px wide, and the entrance to the collabs keeps
  its two columns, both below the row.
- **`/lives`** has icons. Its filters fit one row at 390px (15px text, 16px apart).
- **`/tags` and `/tags/{tag}`** have the row without a switch.
- **`/branches/{branch}`** has `BranchSwitch` there: JP / EN / ID as plain links, the one shown
  underlined (#651). It isn't a `ViewSwitch`, because the three are pages, not views of one thing.
  It has no numbers, which would compare the branches.
- `e2e/list-pages.spec.ts` checks the heights, the widths, the one `<h1>` and that no heading
  level is skipped, that nothing in the row moves while the page streams in or the font loads, that
  the title and its switch fit one row at 320px in both languages (but `/talents`), and that no
  other page preloads Archivo.

### 1.1 A talent's colours

The talent page, its music view and the page of a solo live (`/lives/[slug]`, #504)
use the talent's own colours. Every other page uses the site's, except for the names
on `/talents` (§1.2). Only the colours
change, never the type, layout or logo.

- Everyone's colour is the lighter one (淡) in the official site's design, from the
  source in `src/data/hololive.ts`. Don't mix sources. The site shows the database's
  `talents.color`, so a change to the roster also needs the steps in
  [`ROSTER_SYNC.md`](./ROSTER_SYNC.md).
- Colours that need a lot of lightening can end up almost the same, so never use a
  colour alone to tell talents apart. In stories, real talents have their roster
  colours.
- `talentTheme` works them out, and `TalentTheme` applies them to the whole
  document, including the nav. Its `<style>` is off while Next keeps the page
  hidden, including when a page first loads hidden because someone has left it. Components use the `accent` / `page` tokens, never a fixed hex or
  the raw talent colour for text. For a transparent tint, use `color-mix`, not a
  hex alpha suffix.
- Text needs at least 4.5:1 over a pure white picture, on the page and on 5% white
  cards. `Backdrop.test.tsx` checks every registered colour and a grid of others.
- Accent text isn't readable on lighter surfaces such as `bg-inset` chips. Use
  `ink` or `muted` there, including on hover.
- The direction section compares a talent only with their own past, shows years
  with fewer than 10 videos as gaps, and ends at the newest year with at least 10.
  Later years aren't shown; with no such year, the section says so instead of a chart, under
  a heading without a year (§1.6). The date of
  the last shown year's newest video is right under the heading, and 0% is a ring,
  never a bar.
- Its heading never says that Shorts or "other" are at their highest: tags miss many
  Shorts, and "other" mixes unrelated kinds. It says nothing about a highest share
  while there is a later year that isn't shown.
- On the music view, a filter or search that finds nothing offers to clear it. That
  keeps the tab and the sort (§3.9).
- `Badge` colours come from its `tone`, never from `className`: `cn` can't settle
  two colours.

### 1.2 The talent list and its pictures

`/talents` shows one picture per talent: six in a row from 1024px (3:4), four from
640px (3:4) and three below that (square). From 768px they are as wide as the search
field, and a name starts where its アバター does; on a phone they reach the screen's edges
(#641). The page is at most 1280px wide, because
wider pictures would look blurry. Names are in the talents' own colours, made
lighter until they have at least 4.5:1 on the lightest the `Backdrop` can be
(`talentNameColor`). The rest of the page keeps the site's colours.
コラボの図では、線と真ん中の光にもタレントの色を使う（2026-12-04 承認のデザイン）。 Inside each
section, the order is branch, generation, debut, then the roster file
(`src/data/hololive.ts`). It is never a ranking. `getTalents()` uses the same rule
without branch and generation. People who aren't in the file come last on their debut
day, by ID. For people in the same generation with the same debut day, the file matched
the official list on 2026-12-02, wherever they could be compared. Some can't be, such
as people who have graduated, because the list shows them separately at the end. So
don't say that the whole order is official.

**Affiliations.** Show a talent's branch and generation with `affiliationLabel`, never
`UNIT_LABELS` directly. It is the same on every page and in both languages: the
branch, a space, then the unit (#431). In English: `JP Gen 3`, `JP Gamers`,
`JP holoX`, `JP ReGLOSS`, `EN Justice`, `ID Gen 3`. In Japanese, the numbered
generations are 「JP 0期生」 to 「JP 5期生」 and 「ID 1期生」 to 「ID 3期生」, Gamers is
「JP ゲーマーズ」 and ASOBI★MAWARI-TAI! is 「JP アソビ★まわり隊！」 (#399). holoX, ReGLOSS,
FLOW GLOW and the EN units stay in Latin letters, as on the official Japanese site.
The branch always comes first, so the JP and ID generations can't be confused, and
it is never said twice: the talent hero shows the branch as a link and then the
unit (`affiliationParts`), so it reads "EN Justice", not "EN, EN Justice". On a
card, the label can break after 「★」. In a branch's list, it goes on its own line if
it doesn't fit.

**Someone in two groups (#654).** Shirakami Fubuki is in the 1st generation and in
Gamers, and is the only one with two (owner, 2026-12-30). For a person, use
`talentAffiliationLabel`; `affiliationLabel` is for a group's own name. It says both
groups everywhere, however narrow the place: 「JP 1期生・ゲーマーズ」, `JP Gen 1 & Gamers`.
It is never shortened or made smaller. If it doesn't fit, it breaks between the two groups
(`AffiliationText`). The talent hero says 「hololive JP の1期生、ゲーマーズのタレント」 ("hololive
JP’s Gen 1 and Gamers"), and each name links to its own list. Fubuki is in both groups'
lists (`/talents?group=`), each in the order debut, then roster file, and is counted in
both. In the whole list, in a branch's list and in every other count, Fubuki is there once, at
the place of `Talent.generation` (Gamers). The second group is in
`src/data/talent-groups.ts`, not in the database: ask `groupsOf` or `isInGroup` who is in
a group, and never compare `generation`.

**Sentences side by side.** When two dictionary strings make one paragraph, join
them with `joinSentences` (or put `sentenceGap` between text and a link): a space in
English, nothing in Japanese. The story tests fail when English text runs together,
as in "wrong.Videos" (#431).

**Graduated or no longer active.** These people are in one section after the
branches, with the same order and cards. A section with nobody in it isn't shown.
Every branch number counts **active members only**: the people in its own section,
never the last one. That holds for the branch's heading, its filter tab (and 「すべて」,
their sum) and its branch page (`/branches/[branch]`), so all three say the same
number (#429). The last section has its own heading and number. The branch page lists
the same people under a heading of their own, 「卒業・活動終了」, and its head count (in the
sentence under the title) leaves them out; its totals still include them, as part of the
branch's history. When a search matches only people in
the last section, every tab says 0, so a note by the tabs says how many are in the
last section. The collab picker (`?view=collab`) is the exception: its branch tabs
count everyone it shows, graduates included, because graduates can be chosen there
(their past collabs are on the map) and a tab must match the avatars under it. The list is `src/data/ended-activities.ts`. Add someone only when
the day in an official announcement has passed, and record that day, the link and
the review date. This includes 配信活動終了 (conclusion of streaming activities),
even if the person stays affiliated, because COVER calls it a form of 卒業. It
doesn't include breaks, a change of agency, or anyone whose activities officially
continue. If it's unclear, leave them in their branch. Never record a reason.
Someone must check every added or changed entry against its announcement. The tests
check IDs, duplicates, links and dates, but can't tell who belongs on the list.

**The pictures** are in `src/data/talent-pictures.ts`. Each entry has a talent, a video and
a crop in pixels of its 1280×720 thumbnail. `x`, `y` and `width` set the 3:4 crop.
The square one has the same `x` and `width`, and starts at `squareY`. Someone must
look at both crops of every new or changed entry. The unit tests check IDs,
duplicates and bounds. An e2e test replaces the pictures with test ones. At 390px
and 1280px, it checks the position and size of each card's crop in the source
picture, and nine points inside the box: each must show the right part of the
picture, not a bar. At 1280px, it checks both `maxresdefault` and the barred
`sddefault`. It doesn't check where the box is on the page, or the rest of the
box, such as its edges. No test can tell whether a crop is a good one. We load
thumbnails from i.ytimg.com and don't keep copies.

**Choosing a picture.** Go through the videos in this order, and use the first that
meets every condition, not a favourite. Within 1–4, go through that talent's own
videos, most viewed first, then newer first. Videos with unknown views come last.
Never compare talents' views.

1. A solo original song on their own channel.
2. A solo cover there.
3. A song there with other people, in the same order, if the crop can show only
   them.
4. Another video there, such as a new outfit or an anniversary. If the site has no
   views for these, start with the newest.
5. The same order again, without conditions G, H and I. Record it as an exception.
6. An official picture that shows their face, such as their channel icon. Conditions
   G, H and I don't apply, but the others do where they can. Record it as an
   exception. The list only takes videos, so this would need a code change.

If nothing fits, leave them out of the list. Never use Shorts or members-only
videos, and in 1–3 never use karaoke streams or dance covers without singing. A
unit's channel isn't a member's own. If two people share one channel, it counts as
both people's own. A video there is solo if its title says it is one person's
version and only that person is in the picture. "Solo" follows the site's data,
unless the title or picture shows that other people took part.

| | Condition |
| --- | --- |
| A | Recognisably them as they look now, not an earlier look or another character. |
| B | Only one face in the crop, and not the same person twice. Mascots don't count. |
| C | In both shapes, both eyes and the mouth show, and nothing cuts off or mostly covers the face. In profile, the visible eye and the mouth show. Closed eyes are fine. With glasses or hair in front, the eyes' shape must still be clear. |
| D | No text or logo on the face, and no cut-off title or large text. Small text at the edge may cover up to a tenth of the crop. |
| E | The thumbnail is 1280px wide, the 3:4 crop is at least 65% of its height, and the picture isn't blurry at its real size. |
| F | No blood, injury, crying, heavy blushing or similar. |
| G | Forehead to chin is at least 25% of the 3:4 crop's height. If the forehead is hidden, use twice the distance from the middle of the eyes to the chin. |
| H | In colour, so their hair or eye colour is clear: no monochrome, line art or strong tint. |
| I | Not super-deformed (chibi). Pixel art and hand-drawn styles are fine. |
| J | No bands, borders or margins from outside the picture, in either shape. Decoration drawn as part of the picture may stay. |

**Changing a picture.** View counts never change one. Review a picture only when its
video is no longer available to everyone or the talent's look has changed a lot. A new talent
also needs one.

**No picture.** If a talent isn't in the list, or none of a picture's files load, the
card shows a plain gradient in their colour. It never shows a first letter, an
outline or someone else. Finding YouTube's grey "missing" picture needs JS.

**Loading.** Cards load their files straight from YouTube, without Vercel's image
optimisation. From 640px they use `maxresdefault` WebP (1280×720). The crops are
351–540px wide in that file, but only about half that in the next size down, which
would look soft on high-density screens. Below 640px, where the squares are small,
they use `sddefault` WebP (640×480, with bars). On 2026-11-30, all 74 pictures had
both files. On 2026-12-02, so did the four new ones for ASOBI★MAWARI-TAI!.

A `<picture>` changes file at the same width as the crop's shape (Tailwind's `sm`),
so the browser chooses and downloads only one. From 640px the order is
`maxresdefault`, `sddefault`, then `hqdefault` JPG. Below that, `maxresdefault` comes
last. A file that fails at one width isn't tried at the other, and after the last one
the card shows its gradient. Chromium doesn't report an error if it changes file
after a resize and the new one fails. So `VideoArt` makes a new `<img>` whenever the
width crosses 640px, even if that happened while another page was open.

The first 12 pictures load early and the rest are lazy. Chromium starts lazy images
well before they are on screen. These are its downloads from YouTube on 2026-11-30,
in Japanese, including the backdrop (about 13 KB). In English, they differed by less
than 0.02 MB.

| Screen | Before scrolling | After scrolling to the end |
| --- | --- | --- |
| 390×844, 3x | 2.14 MB (54 pictures) | 2.98 MB |
| 820×1180, 2x | 4.44 MB (44 pictures) | 7.37 MB |
| 1024×768, 1x | 6.19 MB (63 pictures) | 7.37 MB |
| 1280×800, 1x | 5.10 MB (52 pictures) | 7.37 MB |

**Streaming.** The page is partially prerendered. Everything that reads the search
params is under `<Suspense>`, so the prerendered part has the names of the views, but
not their links. The links replace the names when they stream in, so a prerendered
link would lose keyboard focus. The names look the same, can't be focused and are
hidden from screen readers. The content waits as on every page (§1.7).

### 1.2.1 A branch's page (#651)

Approved by the owner on 2026-12-30. No boxes: each section has a short name, a note in 14px
and a list with thin lines. From the top:

1. The title row with `BranchSwitch`, the sentence, then links down to ライブ, 歌 and 記念日.
2. **グループ:** the year, the group's name (to `/talents?group=`) and its active members, five
   アバター in a row, 132px on a PC. The groups are in roster order and the year is the first debut
   of anyone who was ever in it. Fubuki is in both groups and counted once (#654).
3. **ライブ:** the next three with someone from the branch, in the rows of `/lives` (`LiveFaceRow`).
   The faces and 「ほかN人」 are only the branch's people. Of a tour, only the stops still to come
   that they join count, for its dates, its order and who is shown.
4. **歌:** the newest of what `/music?branch=` lists, six on a PC and four on a phone, without views.
5. **誕生日・記念日** of active members within 30 days, by date.
6. **卒業・活動終了**, then the branch's totals, small, with the note of §1.5.

- A section with nothing in it isn't shown, and neither is its link.
- Below 1024px the members are under the group's name. Under an アバター, a name breaks at a space or
  「・」 first, and then only between groups of two to four letters, so no line is a single letter
  (`BranchPeople`; a story checks every name, also of the people who graduated, at 320px in
  both languages).
- "Today" is the day in Japan when the page is opened, so a live that has ended doesn't stay.
- On `/talents`, a branch's heading (「JP 43人」) leads here. The tabs still filter.

### 1.3 Official penlight colours

A talent's page shows their colour and the fes. it is from in one line below the
debut. It is plain `muted` text: official sources give only the names, so there is
never a hex code, a swatch or text in that colour. Always show the fes., because the
colour may not be their current one. If someone has no entry, nothing is shown.

`src/data/penlight-colors.ts` has each person's colour from the newest official
hololive fes. list that has them, the page each list is on, and the date they were
checked. Don't use other concerts, a unit's colour, unofficial sources or a guess.
If a colour isn't clear, leave them out. Never record a reason for leaving. The
English dictionary keeps the official names in normal case. The Japanese names are
our own, and each colour's must be different.

After each fes., once its official list is out:

1. Add its page to `PENLIGHT_SOURCES`.
2. Change the colour and the fes. of everyone in the new list, even if their colour
   is the same. Keep everyone else's entry. New people must be in the roster first.
3. For a new colour name, also add it to `PENLIGHT_COLORS` and both dictionaries.
4. Update the review date, and the counts and examples in the tests. Count them on
   the list itself, not in the data.

Someone must check every added or changed entry against the list, which is an image.
The tests check IDs, names and counts, so they miss two people with swapped colours.

### 1.4 Controls

- **Anything you press has square corners** (#522): buttons, filters, search boxes and
  page numbers. Rounded corners are for
  pictures and panels, circles for アバター. `rounded-label` (4px) is only for labels you
  can't press and the focus ring of the nav's and footer's links.
- **A filled filter that is chosen has the accent as its background, `on-accent` text and a
  ✓**, on every page, so it doesn't depend on colour. One exception, decided by the owner
  on 2026-12-27: the unit filter on `/talents?group=` has the accent and an ×, and no ✓.
  The × already marks it as chosen, and it isn't one choice among several.
- Text that only narrows a list can stay plain text with an underline, the chosen one in the
  accent (`/lives`, the branches). Views are switched with `ViewSwitch` (§1.0.1).
- Every icon the site draws is in `Icon` and in the UI/Icon story, never an `<svg>` or a
  text symbol inside a component (#526). Two exceptions: the menu button's three lines
  (`MenuLines`), which move one by one, and the official YouTube and X logos (`BrandLogo`,
  #670), whose shape and colours must not change. A link's words end with → (`arrow-right`), and a
  count that is a link has › on its right (`caret-right`). The X links on a talent's page have
  the logo in front instead of an arrow.
- The pager (`MusicPagination`) also uses ‹ and › (`caret-left`, `caret-right`), alone, for
  the previous and the next page (#630). Each is 44px square with no background, and named
  for screen readers. The first page has no ‹ and the last page no ›, with no gap left. Both ends have
  three numbers (1 2 3 … 100, 1 … 98 99 100) (#639).
  The numbers are 44px high, and close together on phones so that they stay on one row. The
  line below says only the page (「5/100ページ」): the count is above the list.
- While the next page loads, the アバター someone pressed gets a dark veil (`#0b1226`, 65%)
  and a ring 40% as wide in the middle (`LinkPendingRing`, `avatar`; `square` over the square
  ones of a branch's page, #651). That person stays
  bright while the rest of the page dims (`data-nav-person`), and no line shows through
  the dimmed faces (`data-nav-solid`) (#524).
- A search is sent with a filled square (`SearchButton`). Its box (`SearchField`) has an
  × while there is text. The same × takes out a chosen person (`ClearChoiceLink`). All are
  at least 44px each way (#525).
- The underlined search fields have one size, from `search-line.ts` (#632): 28px text in a
  64px field from `md`, 20px in 54px on a phone, and a 44px button, on the home page too.
  While someone types, the underline goes from 2px to 5px, with no box round the text and
  nothing moving; the × and the button keep their own rings, and the line stays thin. The
  placeholder names what is searched (「曲名・タレント名」, 「出演者名」). The small box in a
  talent's song list has 16px text (an iPhone zooms in below that) and a 2px ring in the
  focus colour. Forced colours show an outline on each.
- A plain text link that can be narrower than 44px uses `focus-box` (#521), not
  `min-w-11`: the link stays as wide as its text, so a row still starts at the page's left
  edge, and the box to tap and the focus ring are centred on the text.

### 1.4.0 The header and its menu (#636)

- **The bar** is 76px high at every width and scrolls away with the page. On a PC: the logo,
  Music, Talents, Lives, the other language, the menu's button. On a phone: the logo, Music, Talents,
  the button (`NavLinks`). Narrower than 360px the logo is its mark only. The links are in English
  on the Japanese site too, with `lang="en"`, and the Japanese word is read out after each (#650).
- **The menu** (`SiteMenu`) is the whole site, in a drawer from the right: 360px wide from `md`,
  else 312px or 80% of the window, as high as the window. Its links are in `site-menu.ts`: a new
  page or view people should find goes there. In order: 歌 (曲の一覧), タレント (アクティビティ,
  コラボ), ライブ (カレンダー), タグ, the branches, and the other language at the bottom. The sections
  are 22px, what is under them 16px (#643). On the Japanese site a section has its English name
  first and its own word small beside it, 「Music 歌」 (#650), in the site's font. What is under
  them is in Japanese. The footer's four links are like the header's: English, with the Japanese
  word read out.
- It is opaque (`--hs-menu`, `#0b2263`) with the site's own colours, also over a talent's page.
  The rest of the window is darkened (`rgb(4 8 24 / 0.6)`).
- The drawer has a logo of its own at its top left, in one row with the ×. The header's logo stays
  where it is, dimmed like the page. The header's links and button are hidden while it is open.
- The section you are in has the accent. A line is under exactly the page shown, `?view=`
  included. A filter (`?q=`, `?branch=`) doesn't change which page it is.
- It is a modal `<dialog>`: the browser keeps the page behind it inert and closes it on Escape.
  The ×, the page behind and every link in it close it too, a link to the page shown included.
  So does a new page or view that comes while it is open.
  Focus starts on the × and goes back to the button. The page behind doesn't scroll, and nothing
  moves when its scrollbar goes (`useHeaderMenu`).
- Its buttons also have `commandfor`, so the browser opens and closes it by itself before the scripts
  run (Chrome 135, Firefox 144, Safari 26.2). An older browser waits for the scripts.
- Every link has at least 44px each way to press, by an invisible area where the word is smaller.
- It opens in 320ms and closes in 220ms, its words one group after another. Only `transform` and
  `opacity` move, and nothing does with `prefers-reduced-motion: reduce`.
- **The language switch** (`LocaleSwitch`) is the same in the header, the menu and the footer: only
  the other language, by its own name, with the `globe`. It is muted and never underlined, so it
  isn't taken for the page shown. It keeps the page's query. The query is only known once the
  scripts run, so that prerendered pages stay prerendered: until then the link has the path alone.
- Without scripts the menu's button isn't shown. The footer has every section and the other
  language, so it is the way around then.

### 1.4.1 Something failed (#528)

- Use `ErrorBand`: a 3px line on the left, a light red band, the `warning` icon and white
  text. `md` goes above the button that tries again, `sm` under a row. Never say a failure
  with colour alone: a red talent's accent is almost the same red.
- The colours are `--hs-error` (`#ff5a5a`, the line and the icon) and `--hs-error-band`
  (`#ff3b3b` at 20%, over the page). They are the same on every page, a talent's too.
  `ErrorBand.test.tsx` checks them on everyone's background: 3:1 for the line and the
  icon, 4.5:1 for the text. Never use them for text, or for anything that isn't a failure.
- "Nothing matches", an empty list and the 404 page aren't failures, and don't look like one.
- The band says what failed, in one sentence. The button says what it does next: only
  「もう一度読み込む」, with no count.
- Put it in a `StatusMessage` that is on the page before anything fails and is never hidden,
  with a new `turn` for each result. A screen reader then reads a second failure too.
- Focus stays on the button when it fails and while it tries again. The page scrolls by the
  band's height, so the button doesn't move from under the finger. On success, focus goes
  to the first new row.
- While trying again, the band stays, dimmed, and a ring (`link-pending-ring`) turns after
  the button's label. The band goes as soon as more rows show. Dimmed, the line and the
  icon may be below 3:1: they repeat what the text says, and the text stays at 4.5:1 or more.
- When a whole page fails (`PageError`, in `error.tsx` and `global-error.tsx`), the same
  icon and red go over the heading, with no band.

### 1.4.2 Lives on a talent's and a song's page (#505)

- The only order is the date. Never a count of someone's lives or songs, and nothing that
  compares talents or songs. The button that opens the rest says only how many rows it opens.
- Both lists use `LiveRow`, whose pieces `/lives` shares: the days on the left (above the
  title on a phone), with the year only where it changes. The title's link covers the row.
- **`TalentLives`**, right after the songs: every live to come, soonest first, then the five
  newest past ones, then a link to all of theirs on `/lives`. A guest has a 「ゲスト」 badge.
  Someone who joined only some stops of a tour has those cities and days, and for them it is
  past after the last of those. "Today" is worked out for each request, never cached.
- **「本日開催」** (`TodayMark`, #660) is beside the date on a day with a show, in Japan: on `/lives`, a
  talent's and a branch's page, and the live's own. A tour has it only on the days of its stops, of
  those in the row when they aren't all. It is in words, not only a colour, and worked out for each
  request. It doesn't say 「開催中」: the start and end times aren't known. The calendar has no mark.
- **`SongLives`**, after the videos: one row per live, newest first by the first day the song
  was sung there. Five rows, then a button that opens the rest in place.
  - Up to 10 singers are named, each a `TalentChip`; someone outside the roster is only a name.
    More than 10 are 「出演者全員（26人）」 when they are the whole cast of those shows,
    「ゲストを除く出演者全員（17人）」 when the live had guests, or 「歌った人：15人」. Never name only some of them: that would pick favourites.
  - On a tour, whoever sang it in only some of the cities has them in brackets.
  - When no source names the singers it says so, with the show in brackets if only that one's
    are unknown. A solo live's song without names was the artist's.
  - 「メドレー」 is there when it was only part of a medley at that live. When more than one
    person sang the medley, 「メドレーを歌った人：」 comes before the names, 「出演者全員（n人）」 or
    the number: no source says who sang which of its songs. One singer sang all of it, so
    their name stands alone.
  - A song with a 「、」 in its name must be in `TITLES_WITH_JOIN`, or a medley splits it.
- A live's page and a song's page decide with the same function (`songKeyOfTitle`) which song
  a title is, so a link one way always has one back.

### 1.4.2.1 The games on a talent's page (#707)

`TalentGames`, under 「よく遊ぶゲーム」. The choice is `buildTalentGames` (`domain/talent/talent-games.ts`).

- **What counts:** tags on the talent's own videos that have the `game` category. Categories,
  formats (「初見」), hashtags, talents' names and a short list of other topics (`Cooking`) don't.
  The categories and tags are automatic, so a few mistakes remain.
- **Spellings** that share a tag page are one game (`SYNONYM_GROUPS`, #383): `ARK` and
  `ARK: Survival Evolved`. The tag page also lists other talents' videos, and those without the
  `game` category, so its numbers can be higher.
- **Up to four games with their newest stream:** the picture and title go to YouTube, the name and
  count to the tag page. Never a Short, a video that 「最近の動画」 shows, or the same video twice.
  A game without such a stream goes to the text links, and the next one takes its place.
- **「ほかのゲーム」:** the rest of the eight most played, as text links.
- Four columns from `lg`, two below. Fewer games keep the width of their column.
- The order is one person's own. Never compare talents by a game.

### 1.4.3 The one video at the top of a song's page (#616)

A song's page is about one video. Its picture, the backdrop, the button and the summary all use
it, and there is only ever one picture, however many videos the song has. `pickSongHero` chooses
it from every video of the song, so a filter or an order never changes it.

- **A song with an original** (by `songDisplayKindOf`): its music video, never a Short when there
  is a normal video. Titles with "MV" or "Music Video" come first, but many music videos don't say
  so, so it isn't required. Teasers, 3D lives, live versions, 推しカメラ and clips come last. The
  earliest wins a tie. With only Shorts, it is the earliest Short.
- **A song with only covers:** the first video. When that is a Short, the same person's earliest
  normal video, or the Short when they have none.
- A karaoke stream has many songs, so an original's Short wins over it. A cover-only song may start
  with one.
- The words are looked for in the title and in the format tags (`NON_SONG_FORMAT_TAGS`), as whole
  words only: not "MVP", "#hololiveclips" or "Eclipse".
- **The button** says 「最初の動画を見る」 when it is the first video, and otherwise
  「オリジナル曲を見る」, or 「{name}の動画を見る」 on a cover. The summary then says who posted it
  and when, instead of who was first.
- **The picture** is 16:9: 60% of the width beside the text from `lg`, and the full width under the
  button below it. A Short stays vertical. It loads `maxresdefault` (1280px) straight away and falls
  back to smaller files in the same box.

**The song a search finds** (`SongMatch`) shows the same video, from the same function, also as one
whole picture: 46% of the row beside the text from `md`, and the full width under it on a phone. A
Short stays vertical, 180px wide on a PC and 200px on a phone. Its text names the first post
(「最初は{name}、{date}」), also when the picture is a later cover by the same person. When the picture is
an original that isn't the first video, the text names that one: 「オリジナル曲は{name}、{date}」.

**The home page is different, by the owner's decision (2026-12-28):** each song there shows three
pictures, chosen by `pickSongArt`, Shorts first.

### 1.5 Japanese wording (#531)

The words the Japanese site uses. `src/i18n/sentences.test.ts` fails when `ja.json` has
one of the forms it can find; the rest, and text outside the dictionary, need a reader.

| Use | Not | Why |
| --- | --- | --- |
| 現在、／表示されます／確認できている／掲載します | いま、／出ます／分かっている／載せます | The owner's choice (#523) |
| いま (before the words it belongs to: 「いま伸びている」) | 今 | 今週, 今日 and 今まで stay in kanji |
| Shorts | ショート | YouTube's own name |
| ほか | 他 (but その他) | One spelling |
| いちばん | 最も | Fits the site's voice |
| 分かる・分からない | わかる・わからない | One spelling |
| 人 | 名 | The same counter everywhere |
| 歌枠 | 歌枠ライブ | 「ライブ」 is another page |
| 高評価 | いいね | YouTube's own word |
| 大台 | マイルストーン | One word |
| ブランチ (JP, EN and ID) | 支部, グループ (fine for generations and units: 「3グループ」) | The owner's choice (#642). 「GROUP」 is a kind of live |
| 本 for videos and streams, 回 for collabs, 回 or 回再生 for views | 5配信, 53 バージョン, 回視聴 | §3.8 |
| 配信・動画の数, 配信・動画53本, 自分の配信・動画 (the name of a count) | 配信数, 53本の配信, 動画数 | The count has uploads in it too (#555) |
| 絞り込む, 絞り込みを外す | 絞る, 絞り込みを解除, フィルタ | One word for one action |
| 検索 (a search field and its button) | 探す | 「歌を探す」 as an invitation is fine |
| 歌 (the section, its page and its search) | 楽曲 | The owner's choice (#655). 「オリジナル楽曲」 is only a tag in the data |
| 開催予定, 開催済み (headings over lives) | これから, これまで | A heading is a short name (#655). A live under way is still in 開催予定 |
| 誕生日・記念日, 次の記念日 (which can be a birthday) | お祝い | The owner's choice (#655) |
| 閉じる | たたむ, 少なくする | One word for one action |
| {count}人をすべて見る | すべてを出す, {count}人すべて | One word for one action |
| タレント, タレント一覧 | ロスター | That is our word, not a visitor's |
| 〜 (U+301C), %, + | ～ (U+FF5E), ％, ＋ | Look-alikes; ＋ stays in a formula with ÷ |
| 出演：, a full-width colon | 出演:, a half-width one | Japanese punctuation |
| 。 between sentences | 「 — 」 in a sentence | That is English punctuation; page titles keep it |
| 53本, 66万回再生 | 53 本, 66万 回再生 | No space around a number, except between a name and its count: 「歌ってみた 12」 |
| HoloSphere で, Shorts も | HoloSphereで, Shortsも | One space between an English word and a particle; none in one word (YouTubeチャンネル) or beside 、。（） |
| hololive JP; ホロライブ alone | ホロライブ JP | English with a branch's name |
| ファンが作った非公式サイト | ファンが作る非公式のサイト | The approved sentence (#445) |

- 歌 is the section, its page and its search, and also a video of a talent singing (not 踊ってみた,
  Shorts or 歌枠). 曲 is one song when counting.
- **配信 is the main word (#555):** the talents mostly livestream, and 「動画」 alone reads as
  uploads only. So it stays in 配信時間の合計, 配信の傾向, 配信の時間帯, 最近の配信, 配信したタレント,
  配信者 and 「配信の{percent}%がコラボ」. Only the name of a **count** says 「配信・動画」: we don't
  record which videos were live, so covers, music videos and Shorts are in it.
- **Total time, shares and the time-of-day chart** say it in a note beside them:
  「歌ってみたや MV、Shorts も含みます。」 Leave it out where the text already says so (a legend
  with 歌ってみた and Shorts in it does), or where the number leaves them out (collabs in 回).
- A link has the name of the page it goes to: 「アクティビティ」, 「コラボ」.
- A note with a 。 inside also ends with one. Headings, buttons and a note of one short
  phrase don't.

### 1.6 Nothing to show (#529)

**A component with no data says so.** Its heading stays, and one sentence goes under it in
`text-muted`, the same size as the others (`text-sm`). When it has a reason to show nothing
instead, write the reason in the component's comment and in the list below.

- The sentence says what isn't there, in the words of §1.5: 「まだありません」 for something that
  can still come, 「確認できませんでした」 for something we can only look for, 「まだ確認できていません」
  for something we can only look for and that can still come, and 「現在、…ありません」 for a list
  that changes every day.
- It must be true. A list that leaves something out says what (「Shorts を除いて」, as the originals and
  the collabs do), and one that
  leaves out what is above it says 「ほかに」. A talent without videos on their own channel gets no
  「まだありません」, because their channel may not be counted yet: those sections are left out.
- The heading has no number or year. Notes about the numbers, the order and links to more go too.
- Never two sentences with the same meaning on one screen. When the page itself says it, it
  leaves the component out (`TagVideos`).
- A page's table of contents links to the sections it shows, empty ones included (this replaces
  the rule of #385 that a section without content doesn't show). The lives are the one exception:
  see the list below.
- Each component has an `Empty` story that checks the sentence.

These show nothing, on purpose:

| Component | Why |
| --- | --- |
| `CrossBranchCovers` | With one branch, it would repeat the list of videos above it (#176) |
| `TalentLives` | Most lives aren't a talent's own, so 「まだありません」 would read as something they lack. Its link in the table of contents goes too (#505) |
| `SongLives` | Only lives with a confirmed setlist are known, so nobody can say that a song was never sung (#505) |
| `BranchLives`, `BranchSongs`, `BranchCelebrations` | The owner wants no empty section on a branch's page. Their links under its sentence go too (#651) |
| `BranchGroups`, `BranchToc` | The page says when a branch has nobody; links to nowhere |
| `TalentSection` | A filter empties many at once. The page says so when nobody is left (§1.2) |
| `TalentMatches` | Most searches are for a song, and the list of videos says when it is empty |
| `LiveCalendar`, a month on a PC | The dimmed month shows it. The words are there on a phone and for screen readers |
| `TalentUnitMates` | Only for new talents, so nothing is missing |
| `SongStage` | It has no heading, and 「新しい歌」 on the same page says that there are none |
| `VideoBadges` | Marks that most videos don't have |
| `TalentToc`, `MusicPagination` | Links to nowhere |
| `MusicFacetBar` | Nothing to choose from, and the list below says that it is empty |
| `Backdrop`, the picture in `SongHero` | Decoration |
| `SummaryText` | A text itself. Each page has its own way to say that it has no data |

So do small additions inside a component whose main content or text is on the same screen, such
as the partners in `TalentSummary` or the guests in `LiveHeader`.

---

### 1.7 While a page loads (#618)

Decided by the owner on 2026-12-28: no skeletons, and every page loads the same way.

- **Going to another page of the site** (a link, a filter, back or forward): the page being
  left stays, dimmed, with the bar at the top (`NavProgress`) and the ring where someone
  pressed (#490). When the new page is ready, all of it takes the old one's place. There is
  no skeleton and no empty screen in between. The address changes with the page; with back
  and forward the browser changes it first.
- **A first visit or a reload:** the site header, then `PageLoading`: empty, a full screen
  tall so the footer stays below the window, with `aria-busy`. What a page has before its
  data, such as a title or a talent's song count, shows at once. No bars, boxes or pulsing.
- Wrap what waits in `PageSuspense`, once per page, after checking the id (an id checked
  under it can't be a 404). Don't add a `loading.tsx`, a `key` on it, or another boundary
  inside it. `loading-placeholder.test.ts` checks the first two, and that each fallback is in
  `OnlyInServerHtml`.
- **How it works:** in the browser the fallback itself waits. React then looks for a
  boundary further up, finds none, and a Transition (which Next's router uses) keeps what
  is on the screen. Both are documented in React's `<Suspense>` reference. After an update
  of Next or React, `e2e/page-switch.spec.ts` shows whether it still holds.
- **Two things to avoid,** because the page freezes until the content arrives: an urgent
  context update above `PageSuspense` while it waits, and a client component inside it that
  suspends outside a Transition. Use `startTransition` for both.
- **Searches** use `next/form`, so they go to their results as a link does. The box keeps
  its text and focus (on a touch screen it lets go, to close the keyboard) and follows the
  address after back or a cleared search. What was found is read out, also after a filter
  (`SearchField`'s `result`). Without JavaScript they are plain `GET` forms. The bar and the
  dimming show the wait; the button has no ring.
- **When the data doesn't come:** a failed request makes Next load the page from the
  server, and an error shows `PageError`. If there is no answer at all, the old page
  stops being dimmed after 20 seconds and can be used.

## 2. Target audiences

Full detail in [`docs/UX_STRATEGY.md`](./UX_STRATEGY.md) §2–3; the recap that drives this spec:

### Persona A — "The Oshi Devotee" (mobile, single-talent focus)

- **Context:** mobile-first, low patience for slow loads, deep on **1–3 talents**.
- **Goal:** "Show me everything about *my* oshi" — how much they stream, favourite themes,
  collaborators, milestones, growth.
- **Primary surface:** the **Talent Detail** page (`/[lang]/talents/[talentId]`).
- **"Wow" moment:** the page loads instantly and feels like a **personalized trophy case**.
- **What this demands of the UI:** fast (scoped cache), localized (EN/JA), celebratory,
  glanceable, and **light on the wire** — no heavy chart-library JS shipped to mobile.

### Persona B — "The Fandom Explorer / Clip Curator" (desktop, macro focus)

- **Context:** desktop-first, multi-tab, comfortable with charts and filtering; broad across
  generations/branches.
- **Goal:** "Show me the shape of the whole fandom" — trends, the activity rhythm, which
  games/themes drive engagement, and the interesting connections.
- **Primary surface:** the **activity view** (`/[lang]/talents?view=activity`) and the
  **tag overview** (`/[lang]/tags`), then **drill into** Talent Detail.
- **"Wow" moment:** spots a surprising association or rising trend, drills into a talent,
  finds a stat worth sharing.
- **What this demands of the UI:** rich cross-talent **associations** (not rankings),
  **trend-over-time**, consistent **drill-in**, and **deep-linkable/shareable** views.

---

## 3. Component → data mapping

Each component below names the **exact table / payload type it consumes** (defined in
[`src/db/schema.ts`](../src/db/schema.ts) and the pure builders in
[`src/scripts/_associations.ts`](../src/scripts/_associations.ts) /
[`src/scripts/_milestones.ts`](../src/scripts/_milestones.ts)), the **persona/surface** it
serves, the **rendering approach** (see §4 for the hybrid-charting rationale), and the
**guardrails** it must honour.

> **Pattern (mandatory).** Every visualization follows `docs/visualizations.md`:
> pure aggregation/geometry in `src/domain/`, a thin component that renders the output and
> owns only interaction state. The server page reads via `src/db/queries.ts` and passes
> **pre-aggregated, serializable** props (never raw rows — the lean-payload discipline from
> the CHANGELOG 1.0.1 26 MB → <1 MB fix).

### 3.1 Moments (盛り上がった動画) — Persona A

| Field | Value |
| --- | --- |
| **Serves** | Persona A · Talent Detail (`/[lang]/talents/[talentId]`) |
| **Component** | `TalentMoments`, which replaced the Trophy Case in #387 |
| **Consumes** | `talent_milestones` (`most_viewed_stream`, `nth_game_stream`, from `_milestones.ts`), the days a video's comments rose, and the video with the most likes and comments per view |
| **Builder** | `src/domain/talent/moments.ts` |
| **Render** | A list, newest first, each with its picture, or a plain panel when no video is known |
| **Drill-in** | A moment opens its video on YouTube, when the video is known |

**Guardrails:** celebratory only — **never** "ranked #N among talents"; a talent without any
moment gets words that don't read as a lack, never a zero or a deficit (§1.6).

The nightly job deletes a kind the talent no longer has (`_milestone-write.ts`), as when
one of ten game videos turns out to be the other's alone on a shared channel (#532). It
deletes nothing after a read without view counts.

### 3.2 Word Cloud / favourite themes — removed

The word cloud of a talent's most-used title terms shipped in Phase 1 and was taken off
Talent Detail in #388, along with its read (`getTalentTerms`). Since #394 the nightly job no
longer builds `talent_terms` and `copy-local-to-prod.ts` no longer copies it. The table
itself stays until a later release drops it (a destructive change, so expand → contract,
`WORKFLOW_RULES.md` §3.5). Nothing reads it.

### 3.3 Views gained each week — Persona A

| Field | Value |
| --- | --- |
| **Serves** | Persona A · Talent Detail |
| **Component** | `TalentViews`, which replaced the growth sparkline (#386) |
| **Consumes** | `talent_growth` — one row per talent, which the nightly job builds from `video_stats_history` |
| **Builder** | `src/domain/talent/weekly-views.ts` |
| **Render** | HTML bars, on the server |

How many views the talent's own channel gained each week, and their most viewed videos. A week
without a record is striped and says so, never 0.

**Critical constraint: never read `video_stats_history` on render.** It is the one potentially
large table, and scoping alone could not bound it (an `IN` list over a talent's videos cannot
yield `captured_at` order from the `(video_id, captured_at)` PK, so every matching row is fetched
and sorted). Since #190 the series is **precomputed nightly** into `talent_growth`; the page reads
that row (`ARCHITECTURE.md` §4.5.1).

### 3.4 Activity Heatmap — Persona B

| Field | Value |
| --- | --- |
| **Serves** | Persona B · activity view (`/[lang]/talents?view=activity`) |
| **Consumes** | `analytics_snapshots['activity_heatmap']` → `ActivityHeatmapPayload` (`_associations.ts`) |
| **Payload** | `{ metric: 'stream_activity_volume', timeZone, dayOfWeekConvention, total, byDayOfWeek[7], byHour[24], grid[7][24] }` |
| **Render** | HTML 7×24 grid (`ActivityHeatmap`) |
| **Truthful data** | Render the payload's `timeZone` (`Asia/Tokyo`) caveat visibly; surface `computedAt` |

A day-of-week × hour grid of stream-start volume. The payload is **read-whole** (one small
JSONB row) — no per-render derivation. **Truthful-data guardrail:** the heatmap is bucketed
in a single reference timezone (JST); the payload carries `timeZone` and `dayOfWeekConvention`
precisely so the UI can label it honestly ("activity by JST hour"), not imply per-branch local
time. **Drill-in:** a bucket can link to the streams in that slot (future enhancement; the
snapshot itself stores counts, not ids).

### 3.5 Engagement-by-tag chart — Persona B

| Field | Value |
| --- | --- |
| **Serves** | Persona B · tag overview (`/[lang]/tags`) |
| **Consumes** | `analytics_snapshots['tag_engagement']` → `TagEngagementPayload` (`_associations.ts`) |
| **Payload** | `{ metric: 'median_engagement_density', formula, minSampleSize, tags: [{ tag, medianDensity, sampleSize }] }` |
| **Render** | Large links to each tag's page (up to 20), in the snapshot's order: the name, its **median density** and its number of streams |
| **Framing** | **Association, not ranking** — this ranks *tags*, never *talents* |

Which tags (games, themes and others) go with a higher **median engagement density** across the roster.
**This is the most ranking-adjacent component, so the framing rules are strict:** it ranks
**tags**, never **talents**; the page says it isn't a ranking of talents; each tag shows its `sampleSize` and the published
`minSampleSize` gate so a thinly-sampled tag is visibly caveated; and density is the
**normalized** `(likes+comments)/views`, never raw counts. **Drill-in** (a tag → the streams
/ talents carrying it) needs a **separate read** — the snapshot payload stores only the
aggregate (`{ tag, medianDensity, sampleSize }`), not ids, exactly like the heatmap (§3.4).
`/tags/{tag}` does this: it reads every stream (`getStreams()`) and picks out the tag in
memory. Each name links there through `tagPath`, which writes a `%` as `~25`: Next
answers an encoded `%` with a 500 before the page runs. A tag that is only `.` or `..`
becomes `~2E` or `~2E~2E`, because URL parsers drop those segments. The heading uses the real
number of tags. From `md`, the numbers are below each name. On phones they are to its
right, or below it under 360px. Streams only count here if their views, likes and comments
are all known, so the numbers can be lower than on the tag's own page. The note says so.

**Talents' names.** The ingest prompt asks for no names, but the code only removes a tag
that exactly matches a participant's id. So the list leaves out the names in
`src/data/talent-name-tags.ts` when the page renders, and the note says so. The stored
snapshot has every tag that meets the minimum, so the next tags move up, and an old
snapshot works too. Only this list changes: those tags keep their pages.

- **Full names** in the roster, in English and Japanese, are left out unless they can mean
  something else (`Roboco`).
- **Any other name** needs evidence that its tag always means the talent: check every
  stream with it, and record what they are, how many, and any other use. The tag page
  only shows the latest 27, so a tag with more stays listed unless the rest can be checked
  too. If it also means a game, song or character, the tag stays.
- A name must match the whole tag, compared as on the tag's page (NFKC, without case or
  spaces at the ends). A name that isn't in the file, or is spelled
  differently (`SakuraMiko`, `Amelia Watson`), can still be listed.
- **If no tag is left,** the empty message only says that no tag meets the conditions. It
  fits both missing numbers and a list where every tag was a name.

**The chart on `/tags`** (`CategoryTrends`, `grouped`) puts the ten categories in
five groups when the page renders (`groupCategoryTrends`). The stored snapshot and the
totals don't change. From bottom to top: game `#8FE3FF`, chatting `#4FA3D9`, singing
`#C9B6FF`, Shorts `#6E6BD6`, and everything else `#3A4766`. The legend, the details and
the hidden table run from top to bottom. The chart and its legend leave out a group with
nothing to show for the chosen numbers.

- The fills are too close to each other, and "everything else" is only 2.0:1 against the
  page. So a dark line separates bands (at least 3:1 against one of its two sides), and
  a light one goes around "everything else" (at least 3:1 against the page and against
  it). Every legend swatch has the light outline.
- Lines are 1.5px. With more than 200 points (nine years of weeks), they are 0.5px below
  `md` and 1px below `lg`, or they would hide the thin bands.
- The chart never scrolls sideways. Its text is HTML, so it keeps its size, and year
  labels that would overlap are left out.
- **Scale:** the lines have round steps (1, 2, 2.5 or 5 times a power of ten, and whole
  for streams). The bands use the same scale, so every number is exactly on its line.
- **Unknown lengths are never 0.** A stream with a length of 0 has an unknown length. A
  period or category that has streams but 0 minutes shows "—" ("unknown time" to screen
  readers), and a period without streams is a real 0. If a whole period is unknown, the
  chart has a gap, and the periods beside it reach half way towards it. If only some of
  its categories are, the known ones are still drawn and a note says that the others
  are unknown. The stored totals can't show when only some lengths are unknown, so a
  note always says that streams of unknown length aren't included in the airtime.
  It shows with the airtime, and describes the chart and the slider
  (`aria-describedby`). The hidden table always has airtime, so its caption always says
  that it only counts streams of known length.
- Mouse, touch and pen users point at, tap or drag across the chart for a point's numbers.
  An invisible slider does the same for keyboards and screen readers: its value is the
  date, the total and every category that isn't zero. Escape closes the details, even
  when they were opened by hovering. They also close when a mouse or pen leaves, but
  stay after a click or tap, while the slider has focus. They close when the window
  loses focus. If the slider was focused, coming back to the window focuses it again,
  which opens them even if Escape had closed them. They also close when the chart goes
  away, so they're closed when it comes back: with nothing to draw, or on a page that
  Next.js hides and shows again.
- Scrolling the page and pinching to zoom can start on the chart, and neither changes
  its point. Any other action during a press ends it, even while the details are closed:
  Escape, another period or metric, moving the slider, moving focus, the window losing
  focus, or new data. So does releasing a mouse or pen outside the chart. If a release was
  lost, the press ends with a new press anywhere, or when the mouse or pen next moves
  without a button. The rest of the press, its click and its `pointercancel` then can't
  choose a point or open the details. Between a release and its click, the same actions
  stop the click from taking focus. A press that the browser cancels goes back to the
  point before it, and only opens details that had focus.
- A finger can slide past the chart's edge and lift there. The nearest point stays
  chosen, with its details open, because a touch belongs to where it started.
- Presses keep the browser's own behaviour, such as middle-click scrolling and clearing
  selected text. So a drag from the chart to the text below it selects that text.
  Dragging in from outside doesn't choose a point.
- Buttons are at least 44px and wrap on narrow charts. A check mark shows the selected
  one.

**A tag's page** (`/tags/{tag}`) links back to `/tags`. `#tag` is the title, as on
every list page (§1.0.1), and the newest video's picture is the backdrop, as on `/music`.

- **Videos:** the newest 27. The first three are large (or a 2×2 for four videos, two
  columns for two, and the text beside the picture from `sm` for one). The rest are rows
  with a 148px picture on phones, then three columns from `md` and four from `lg`. They
  all use the same layout, left-aligned: no card spans columns, and empty cells at the
  end of the last row are fine. With 27 videos, 24 follow the large ones, which fills
  both three and four columns. The first two pictures load early and the rest are
  lazy. Below `sm`, the large ones start with `sddefault` and the small ones with
  `mqdefault`. An unknown length shows as "—". The large pictures are as wide as the
  page's other parts from `md`, and reach the screen's edges on a phone. They touch, so
  the focus ring goes over them, with a dark line inside it for light pictures.
- **Heading:** the number of streams with the tag, and of everyone who hosted one
  ("hosts", 「配信者」), in the roster or not. Both count every stream, not only the 27.
- **Talents:** only those in the roster, as is the number in the section's heading. If
  there are other hosts, a note says they aren't included. They're in order of debut,
  then the roster file (`getTalents()`, §1.2), **never by count**. The counts are only
  information. 20 show, and a `<details>` opens the rest, whose button keeps focus.
- Links to talents are at least 44px high. A host who isn't in the roster is plain
  text. With no known talents, one line says so, without a 0 or the note on the order. The
  heading still counts the hosts.
- The placeholder of a first visit is empty (§1.7), so no link in it can lose focus.

### 3.6 Growth & trend charts (rich) — removed

The desktop chart of views, likes and comments over time, drawn with Recharts, is gone, and so is
the library. `talent_growth` is now read only for the views gained each week (§3.3).

### 3.7 Mapping summary

| Component | Persona | Surface | Table / payload | Render |
| --- | --- | --- | --- | --- |
| `TalentMoments` | A | Talent Detail | `talent_milestones` and two more (§3.1) | List |
| `TalentViews` | A | Talent Detail | `talent_growth` | HTML bars |
| `ActivityHeatmap` | B | `/talents?view=activity` | `analytics_snapshots['activity_heatmap']` | HTML grid 7×24 |
| `EngagementByTag` | B | `/tags` | `analytics_snapshots['tag_engagement']` | Links |
| `CategoryTrends` | B | `/tags` | `analytics_snapshots['category_trends']` | Custom SVG stacked areas |

### 3.8 Collab counts (#426)

Every number of collabs on the site counts **sessions** (回), not videos (本). One rule,
in [`src/domain/collab/collab-sessions.ts`](../src/domain/collab/collab-sessions.ts), and
every surface uses it: the talent page's collaborators, the collab view's map
(`ego-map.ts`) and its suggestions (`collab-suggestions.ts`, #491), the pair page
(`/talents/[a]/with/[b]`, `talent-pair.ts`), and the branch matrix (`branch-matrix.ts`,
and the nightly fold in `src/scripts/_dashboard.ts`, which calls the same function).

**Which videos.** First the videos that count are chosen: for two people, the videos
both are participants of; for a branch matrix cell, the collab videos with people from
both branches (two or more from the branch, on the diagonal). Only those are grouped.

**Same session.** Two of those videos are views of one session when:

- they are on **different channels** (one channel's two videos are two sessions, even
  back to back);
- neither is a Short, and each is **10 minutes or longer**, or of unknown length (a
  premiere of a 3-minute MV or manga episode during a stream is not a view of it);
- the later one **starts before the earlier one ends** (an earlier one of unknown length
  counts as still on);
- **two or more people** are in both (always true for one pair's videos);
- they start **within 15 minutes** of each other, or **within 120 minutes** when their
  titles share an event hashtag (`#マイクラ肝試し2026`; NFKC, case-insensitive). A
  hashtag only widens the window, it never joins videos on its own. A video of unknown
  length only gets the 15 minutes.

**Event hashtags.** A `#` tag counts only if it can name an event. Left out:

- a count: a number alone or with its word (`#5`, `#2日目`, `#第5回`, `#5話`, `#part5`,
  `#day2`, `#3rd`). 【ARK】#2日目 and 【マリカ】#2日目 are not one event;
- generic tags (`#ホロライブ`, `#hololive`, `#VTuber`, `#shorts`);
- the stream categories (`#game`, `#ASMR`), and the bracket boilerplate the tag
  pipeline already ignores (`#雑談`, `#歌枠`, `#コラボ`);
- games and other known titles: the milestone game list and the short spellings titles
  use (`#モンハン`, `#GTA`, `#スプラ`), both in `src/domain/tag/game-tags.ts`, and every
  spelling in the tag synonym seed (`#Minecraft`, `#マイクラ`, `#マリカ`). A title that
  spells a game over two words is read as the game: `#Among Us` is not the tag
  `among`.

A number inside an event's name stays (`#マイクラ肝試し2026`, `#ホロ7DTD`): only a tag
that is a count as a whole is left out. Emoji at a tag's end are dropped, so
`#マイクラ肝試し2026🔥` is `#マイクラ肝試し2026`.

**One session's span.** A video joins a session through any of its views, but only if
it also starts within the same window of the session's **first** video: 15 minutes, or
120 when it shares an event hashtag with one of the session's videos. So no session
spans more than 120 minutes of starts, and a relay of eight slots, each 100 minutes
after the last, is four sessions of two slots, not one chain. A session holds **at most
one video per channel**: a channel's second video (a retake after a dropped stream)
never joins through another channel's view of both. Videos are taken oldest first; at
the same start, a video of known length comes first, so one of unknown length (which
only gets 15 minutes) doesn't become the first and keep out a later tagged view. A
video that two sessions could take goes to the older one, and sessions are never
merged. A video whose start can't be read is a session of its own. A session's year is
its first video's, in Japan.

**Length 0.** Ingestion stores only finished videos: the poll, the historical seed and
the override all skip a video whose length is 0 (live, upcoming, or unreadable), and a
stored row's length is never updated afterwards. So 0 only appears in old or hand-made
rows. Such a video can still join a session on the 15-minute start rule.

**Shorts** are counted apart, as videos: tagged `shorts`, or 1 minute or shorter, or
titled `#shorts` and 3 minutes or shorter. A length of 0 is not a Short.

**Wording.** 回 is sessions, 本 is videos. The pair page shows 「一緒に出た企画 N回」
with a note of the videos and Shorts behind it. Its list has a row per session (回), and
is filtered and paged by session; Shorts are a strip of their own, in 本. A view count
reads 「N回再生」, so it is never mistaken for a count of collabs. Guest appearances (ほかの人の配信・動画への出演) are videos: 本.
The collab view's note and the branch matrix's note say what a count is.

**A talent's total.** A talent's lifetime count (`sessionCount` from
`buildCollaborationGraph`, which breaks ties among the collab view's suggestions) is
sessions too: all of the talent's collab videos, grouped by the same rule, so a
three-channel event is one. The pair counts can add up to more: one session with three
partners counts once for each pair.

**What is still videos.** The collab share (`collab/collab-share.ts`, 「コラボの割合」)
is a share of **videos**, on purpose: of all the videos in a year, how many had two or
more people on them. It compares videos with videos (a three-channel event is three
collab videos out of three), so grouping only the collabs would make it wrong; its copy
says 配信, not 回.

**On the server only.** The rule reads the tag pipeline's lists (`@/ingestion/tags`),
which must not reach the browser. The modules that call it are kept apart from the ones
client components import: the graph's builder is `graph-build.ts`, and the pair page's numbers are
`talent/pair-summary.ts` (client code reaches `talent-pair.ts` through
`talent-url.ts`). `collab/client-bundle.test.ts` walks the value imports of every
`'use client'` file and fails if one reaches the rule or the lists.

**Evidence** (public pair pages, 2026-12-04, counted with this module): すいせい×みこ 641
videos → 361 sessions and 52 Shorts; フブキ×みこ 822 → 376 and 26; カリオペ×キアラ 443 →
311 and 20; ぺこら×マリン 603 → 402 and 47. No session spans more than 120 minutes of
starts. A two-hour window without the hashtag
condition joined manga premieres and unrelated streams; 15 minutes alone missed
#マイクラ肝試し2026 (one view an hour early), #ホロ7DTD and #ホロライブ運動会2022.

**Known limits.** Views that start more than 15 minutes apart without a shared hashtag
stay separate (over-counting, as before, never a false join), and so do views more than
120 minutes after the session's first. Relay slots that overlap their neighbour by a few
minutes and share the relay's hashtag can still join, up to 120 minutes from the first
slot. A retake on the same channel is a second session even when another channel's
view covers both. Participants read wrongly from descriptions (#336) still count. Short non-Short
videos (2–9 minutes) count as a session each.

**The pair page's list** (#430) has one row per session. A row links to one video, the
main one: under a channel filter, that channel's video; otherwise the pair's video in
code-unit order, then the other one's, then the session's first. That way `/a/with/b`
and `/b/with/a` show the same rows. The session's other videos are listed under it as
ほかの視点. The row's date, its place in 新しい順 and 古い順, and its year bar all come from
the session's start (its earliest video), not from the main video. So a session that
crosses midnight on New Year's Eve is in the year it started, and 最初のコラボ is the first
row of 古い順. 再生数順 and いちばん見られた回 use the main video's count. A session with
videos on both channels is under both filters.

**The stored matrix.** The nightly `branch_matrix` snapshot carries `countedBy: 'session'`.
One stored before #426 counted videos and is not shown until the nightly job, or a
manual run of `refresh-analytics.ts`, rewrites it; meanwhile the matrix says it is
waiting for the recount (`waitingForRecount`), not that there are no collabs. Rolling
back past #426 also needs a rerun: the cells' field was renamed (`collabStreams` →
`sessions`), so the old code can't read a new snapshot.

### 3.8.1 Two talents on one channel (#532)

Fuwawa and Mococo share one YouTube channel. The rules for whose video is whose are in
[`ARCHITECTURE.md`](./ARCHITECTURE.md); this is what the pages show.

- **On a talent's page**, a video of both counts as that talent's own, on either page: in
  the numbers, the lists and the pictures. A solo video is only on that talent's page.
- **Over videos** (a branch, a tag, a song, the whole site, what is rising), it counts
  **once**.
- **The note.** Both talent pages say this under the numbers, before anything else there
  except the reason a number is missing. 「全員の配信時間」 has a shorter one at the top of
  the opened list, because the two talents' hours overlap there.
- **Not collab partners (#541).** On either page, the intro names the next most frequent
  partner, both partner lists leave the other one out, and so does the collab map with
  either in the middle. A smaller note right under the intro, above the penlight, says
  why. The map with either in the middle has the same note, under the one on how to read
  it. Someone else's list and map still show the two apart, with no note. The pair page and the whole
  site's collab counts (30 days, branches, share, songs) keep their videos together.
- **Names.** A song card and a tag card show both names, each a link to that talent. A
  solo video shows one. In a Japanese sentence the two are joined with 「と」.
- **The pair page of the two** calls the channel 「2人のチャンネル」. On a page with
  someone else, it is the channel of whichever of the two is in the pair.

### 3.9 A talent's music page (#428)

`/talents/[id]/music` has one set of counts. `src/domain/talent/talent-music.ts` puts
each music video they hosted or took part in into exactly one tab:

| Tab | What it lists |
| --- | --- |
| 歌 | Their songs: everything that isn't in another tab. The same as `listSongs`, which the talent page picks its songs from |
| 踊ってみた | Dance covers without singing (not Shorts). The tab is only shown when there is one |
| Shorts | Every Short, karaoke and dance Shorts included |
| 歌枠 | Karaoke streams that aren't Shorts, including those tagged only `singing_stream`, which the music catalog (and `/music`) leaves out. The page reads them per talent (`getTalentKaraokeVideos`) |

- **What a karaoke stream (歌枠) is** on the music and talent pages (`isKaraoke`): a video over 60
  minutes, or one tagged `singing_stream`. The tag alone isn't enough for a cover, an original or
  a dance of up to 14 minutes, because many ordinary music videos carry it by mistake (#624). Its
  title must say so too (歌枠, カラオケ配信, karaoke, singing stream, unarchived). Charts of video
  types, such as the one on `/tags`, don't use this: they count each video by its first category tag.
- The header's number is the 歌 tab's, and its オリジナル曲 and 歌ってみた add up to it.
  The chips count inside the chosen tab, with the search and the other chip group
  applied, so すべて is the tab's number and each pair of chips adds up to it.
  `talent-music.test.ts` pins all of this.
- Only the 歌 tab has the オリジナル曲 / 歌ってみた chips. A Short, a dance cover and a
  歌枠 each have a badge of their own: a row says Shorts, 歌枠 or 踊ってみた on those
  tabs, whatever its tags, and a `?type=` there is dropped. Equal view counts go
  oldest first, as on the talent page.
- The open tab's link keeps the whole view. Another tab's link keeps the search,
  solo/collab and the sort, and the kind only on 歌.
- The list shows 12 rows on a phone and 24 on a PC, and 「もっと見る」 adds as many
  again. Focus moves to the first new row when it was on the button. The page sends
  the first 96 rows (about 42 KB); past them, 「もっと見る」 fetches the next 96 only
  from `/{lang}/talents/[id]/music/rows?from=96`, and so on, so no response carries
  more than 96 rows. Each batch says where the next one starts (`next`) and how long
  the list is now (`total`); the browser asks for exactly that `next`, so a row
  shown twice (never added twice) can't throw the count off. 「もっと見る」 stays while
  `next` is set, even past the count the page had, and goes away when it is null.
  Repeated params are read as the page reads them: the first value.
- The endpoint is under `[lang]`, not `/api/`: `next.config.ts` rewrites any path
  without a locale to the 404 page before dynamic routes match. It reads only
  `use cache` queries, answers 404 for an unknown talent and 400 for a bad `from`,
  and shared caches keep a batch for 5 minutes (`s-maxage=300,
  stale-while-revalidate=3600`). A search is cut to 100 characters.
- When the view changes (a tab, chip, sort or search), the rows start over, a
  batch on its way is cancelled, and the controls stay mounted, so a focused
  control keeps focus.
- A Short or a 歌枠 row has no song page link: it isn't a release of the song.
- A song's page link says 「この曲のページ」 on an original and 「ほかの人の歌も見る」
  on anything else, never "other covers" on an original. Its count is every video of
  the song in the catalog, and it is left out below 2.
- 次の大台 (#538) is the next of 10万・50万・100万, then every 100万 up to 1,000万, every
  1,000万 up to 1億, and every 5,000万 from there, with no top. 20万–40万 and 60万–90万 are
  not milestones. A song exactly on one heads for the next. `view-milestones.ts` is the
  only definition: the badges and the activity view's 「もうすぐ大台」 use it too, though
  the activity view shows what the last nightly job saved, and only milestones of 100万
  or more (#542): 10万 and 50万 filled its 12 places. A song's line runs from the one
  before, and takes the accent from 90% of the way. A hidden count has none, and shows
  「—」.
- Older links still work: `?shorts=` opens the Shorts tab and `?karaoke=1` the 歌枠 tab.
- The description counts covers and originals. With neither, it says so, and counts
  their Shorts, 歌枠 and 踊ってみた when they have some.
- Someone with no music videos gets no zeros and no tabs: when they debuted, a way to
  their recent videos (or their page, when it has no recent videos to jump to), and
  hololive's three newest songs.
- 「この7日」 (#432) is the views a video gained since the last reading on or before the
  UTC day 7 days before its latest reading, so it covers about 6 to 7+ days, not exactly
  7. The notes say so: 「7日前の最後の記録から」. The nightly analytics job writes it to
  `music_video_gains` with when the base is from (`from_at`) and the latest reading
  (`to_at`) (`src/scripts/_song-gains.ts`). It is only known when the video was read
  within 3 days before that day (its own history row, or a day the sweep ran), the same
  rule as the weekly bars. A video published inside the 7 days, or published on that
  start day and not read before its end, counts every view from 0. Otherwise the row
  shows 「—」, read out as 「この7日の記録なし」. The table is empty right after the
  migration, so every row shows 「—」 until the job runs.
- 「この7日で伸びた順」 is one list, most gained first. A song with no gain goes after
  every song with one (a 0 included), and ties go most viewed first. While the table is
  empty (no song of theirs has a gain), the sort isn't offered, since it would only repeat
  the views order. A `?sort=gain` link still works and lists by views.
- 「いまの伸びなら約○日」 is what is left to the next milestone at the recent pace (the gain
  divided by the days it really took, `to_at − from_at`), rounded up. It is only shown on a song from 90% of the way, with a gain above 0, and
  up to 365 days (`song-growth.ts`).
- The talent page uses the same numbers: each song card has 「この7日」 and the next
  milestone, and 「もうすぐ大台」 lists up to three of their songs from 90% of the way,
  closest first, leaving out the cards above it. With none left, it says so, and says
  「ほかに」 when one of those cards is itself from 90% of the way.

### 3.10 The filter of the music page (#708)

- Four groups of checkboxes: 動画の種類, 曲の種類, 人数, ブランチ. Checked means included, and a
  video shows when it is any of a group's checked values. A group with nothing checked lets
  every video through. No 「〜も」 or 「〜のみ」.
- Each video has one kind: a Short first, then 歌枠, and 通常の動画 otherwise. The page opens with
  only 通常の動画 checked, at the bare URL.
- A number is that value's own, under the search and the other groups' choices. So a group's
  checked values add up to the list.
- 「絞り込みを外す」 goes back to the first view and keeps the search. It shows only when
  something differs from the first view.
- From `lg` the groups are in two columns. Below it they are behind a 「絞り込み」 button, with
  what is checked beside it. The panel stays open after a choice.
- Every choice is a link and the button is a `<details>`, so the filter has no client code.
  The links are `nofollow`.

---

## 4. Technical stack

| Layer | Choice | Notes |
| --- | --- | --- |
| **Framework** | **Next.js 16** App Router, **RSC-first**, Cache Components (`use cache`) | This is **not** the Next.js in your training data — read `node_modules/next/dist/docs/` before writing code (`AGENTS.md`). Pages are async Server Components that read the cache layer and pass serializable props. |
| **UI** | **React 19**, **TypeScript**, **Tailwind CSS v4** | No Tailwind config file; the design tokens are in `src/app/globals.css`. Components are thin; logic lives in `src/domain/`. |
| **Lint/format** | **Biome** (`npm run lint` = `biome check`) | CI gate. |
| **Charting** | Custom SVG and HTML | No chart library (see rationale below). |
| **Motion** | CSS transitions, `prefers-reduced-motion`-aware | Micro-interactions only; never required to convey data. |
| **Testing** | Vitest (unit/component) · Storybook 10 stories · Playwright e2e | All three are CI `verify` gates. Each new component ships a story + the relevant tests. |

### 4.1 Charts without a library — rationale

The codebase has a **deliberate, documented** convention (`docs/visualizations.md`): charts
are hand-rolled SVG or HTML fed by **pure `src/domain/` builders**, with **no charting
library**. It keeps the math exhaustively unit-testable, components thin, and client
payloads/JS lean (the 26 MB → <1 MB lesson).

The original plan allowed Recharts for one desktop chart (§3.6) and framer-motion for the
Trophy Case (§3.1). Both components are gone, and nothing in `src/` imports either library.

> **Bundle guardrail (binding).** A library for charts or motion needs a reason that SVG, HTML
> and CSS can't meet, a dynamic import, and must never reach Persona A's mobile path.

---

## 5. Read-layer plan

**No request-path fetching.** The pages use **cached, tagged read helpers** in
[`src/db/queries.ts`](../src/db/queries.ts), each a `use cache` entry (`cacheLife('hours')` +
`cacheTag`). Simplified signatures:

```ts
// per talent; both also have talentTag(id)
getTalentMilestones(talentId): Promise<TalentMilestone[]>    // talent_milestones, TALENTS_TAG
getTalentGrowth(talentId): Promise<GrowthSeries>             // talent_growth, ANALYTICS_TAG + STREAMS_TAG
// shared by the activity view and /tags
getAnalyticsSnapshots(): Promise<{ tagEngagement, activityHeatmap, computedAt }>  // ANALYTICS_TAG
```

Constraints (all from `ARCHITECTURE.md` §3–4 and `YOUTUBE_ANALYTICS_SPEC.md`):

- **Never read `video_stats_history` on the request path.** The nightly job reads it and
  stores the results (§3.3).
- **`getAnalyticsSnapshots()` reads all of `analytics_snapshots`**, including the rows for
  other boards. Those boards use their own one-row reads.
- **Separate reads.** Milestones and growth are separate reads, side by side, rather than
  part of `getTalentPageData`. The page still appears whole (§1.7).
- **Cache refresh.** After the nightly job, `POST /api/revalidate-analytics` revalidates only
  `ANALYTICS_TAG`. Growth and the snapshots have that tag. Milestones and terms don't, and
  nothing revalidates `talentTag(id)`, so the job's new values for them appear on their
  normal `cacheLife('hours')` schedule (tags: [`src/db/tags.ts`](../src/db/tags.ts)).
- **Provenance through to the view.** Reads carry `fetched_at` / `computed_at` so every
  surface can render "data as of …".

---

## 6. Phasing & child issues

> **The original plan.** Its `/analytics` boards are now on `/talents?view=activity` and
> `/tags`, and growth data comes from `talent_growth`. The tags link to their own pages.
> The planned links from the heatmap don't exist yet. The word cloud and `talent_terms`
> are gone (§3.2).

Each phase ships as its own granular branch/PR referencing `Part of #75` (per
`WORKFLOW_RULES.md` §1.3). Phases are ordered to deliver Persona A's high-frequency mobile
value first, then Persona B's macro dashboard, then richer trends, then polish.

| Phase | Child issue | Delivers | Consumes | Render |
| --- | --- | --- | --- | --- |
| **1** | Persona A Trophy Case | Trophy Case + Word Cloud + glanceable growth sparkline on Talent Detail; "data as of"; table fallback + reduced-motion; read helpers `getTalentMilestones` / `getTalentTerms` / `getTalentGrowth` | `talent_milestones`, `talent_terms`, `video_stats_history` (scoped) | Custom SVG / Tailwind |
| **2** | Persona B Macro Dashboard | Activity Heatmap + Engagement-by-tag chart on `/analytics`, each with drill-in to talents; read helper `getAnalyticsSnapshots` | `analytics_snapshots` (`activity_heatmap`, `tag_engagement`) | Custom SVG |
| **3** | Growth & trends (rich) | Multi-series growth/velocity charts (Recharts, dynamic, desktop-only) + "trending this week"; deep-linkable | `video_stats_history` (scoped) | Recharts |
| **4** | Polish & share | framer-motion micro-interactions across the above (reduced-motion-aware); shareable / OG-image milestone stat cards | — (composes prior phases) | framer-motion |

Each child issue:

- Names the **persona (A/B)**, the **journey stage**, and the **data dependency** (per
  `UX_STRATEGY.md` §5 guidance).
- Ships the pure builder + thin component + **Storybook story + Vitest + Playwright e2e**
  (the CI `verify` gates).
- Verifies the **bundle guardrail** (no chart-lib JS on Persona A's path).
- Passes its own **Strict Lead Engineer self-review** (`WORKFLOW_RULES.md` §2.3).

> Phases 1–2 are independent of 3–4 and can proceed in parallel once this spec merges.

---

## 7. Risks & open questions

| # | Risk / question | Disposition |
| --- | --- | --- |
| R1 | **Ranking-shaming via the engagement-by-tag chart** (§3.5) | Ranks **tags**, and says it isn't a ranking of talents and leaves out known talent names, though others can still be listed (§3.5); shows `sampleSize` + `minSampleSize`; normalized density only. No default cross-talent raw-count leaderboard anywhere. |
| R2 | **Recharts bundle reaching Persona A's mobile page** | `next/dynamic`, desktop-only routes, per-route code-split; verified in each child PR. A lighter lib may substitute. |
| R3 | **`video_stats_history` whole-table derivation on render** | Forbidden — pages read the nightly `talent_growth` table instead (`ARCHITECTURE.md` §4.5.1). |
| R4 | **Word-cloud a11y / mobile** | Binding §3.4 contract: table fallback, `prefers-reduced-motion`, mobile degradation. |
| R5 | **Heatmap timezone honesty** | Render the payload's `timeZone` (JST) caveat; do not imply per-branch local time. |
| R6 | **Null counts rendered as 0** | All formatters render null → "—"; sparklines break the line on gaps; never coerce to 0. |
| Q1 | Fold milestones/terms/growth into `getTalentPageData` vs separate reads? | Decide per Phase 1 child issue on payload-size grounds; default to folding if the page stays one lean entry. |
| Q2 | i18n of milestone `label` / terms (EN/JA) | Labels are generated by the job in canonical form; localization strategy (translate vs display-as-is) decided in the Phase 1 child issue. |
| Q3 | Compare-two-talents (`UX_STRATEGY.md` §5 P1) | Out of scope for this Epic's phases; spin off as a sibling Epic — comparison must stay association-framed, not a 1-v-1 "winner". |

---

## 8. Acceptance checklist

This is the original checklist for the **spec** Epic
([#75](https://github.com/shun2218-dev/holosphere/issues/75)). The Epic is closed and the boxes
were never ticked, so they don't show open work:

- [ ] `docs/UI_SPEC.md` merged into `develop` with target-audience recap, component→table
      mapping, the hybrid technical stack, and a granular phasing strategy.
- [ ] Every visualization maps to a **real** table / payload type in `src/db/schema.ts`
      (`talent_milestones`, `talent_terms`, `video_stats_history`, `analytics_snapshots`).
- [ ] The **no-shaming / no-ranking** rule (principle 1) is honoured by every component,
      especially the engagement-by-tag chart.
- [ ] Off-render / scoped-read constraints stated for `video_stats_history` (`ARCHITECTURE.md`
      §3).
- [ ] Phasing lets each phase ship as its own granular child issue (`Part of #75`).
- [ ] **No application code, components, or API routes introduced by this Epic.**

> **Guidance for the implementing child issues** (carried from `YOUTUBE_ANALYTICS_SPEC.md` §7
> and `UX_STRATEGY.md` §5): name the persona, the journey stage, and the data dependency;
> reuse the pure-builder + thin-component pattern; keep the request path read-only; and ship
> the story + tests that the CI `verify` gate requires.

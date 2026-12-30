/**
 * Music-page domain model (epic #153, issue #154) — the pure, deterministic
 * builders behind the `/music` catalog, song hubs, and talent discographies.
 * Like every other `src/domain/` builder it is framework-free: no DOM, no I/O,
 * no wall-clock. Every classification the music pages rely on lives here as a
 * single implementation point, exhaustively unit-testable:
 *
 *   - **Shorts / karaoke composite predicates (rulings D5/D6).** The `shorts`
 *     and `singing_stream` tags under-cover reality (measured: 1,253 tagged vs
 *     2,841 ≤1-minute videos), so both predicates OR the tag with a duration
 *     threshold. `singing_stream` also over-covers (#624), so on a short music video
 *     the tag needs support. Thresholds are exported constants, fixed by tests.
 *   - **cover ∩ original → original (ruling D8).** A video carrying both
 *     category tags (measured: 2 rows) counts once, as an original — double
 *     counting would make totals lie.
 *   - **Song-tag stoplist.** The 2nd/3rd tag slots mostly hold song names, but
 *     also format markers (`踊ってみた`, `MV`…), series tags, and talent names.
 *     Grouping by song is only honest after those are excluded — and the hub
 *     page's 404 predicate must use the *same* stoplist (Strict Lead note 2).
 *   - **Search normalization.** NFKC + lower-case + katakana→hiragana folding,
 *     applied to both the query and the searched text, so 「ふぉにい」 finds
 *     「フォニイ」. This is why search is a pure in-memory filter, not SQL ILIKE
 *     (ruling D1).
 */

import { STREAM_CATEGORIES } from '../tag/tags';
import type { StreamKind } from '../types';
import { type BranchId, GENERATION_BRANCH, type Talent } from '../types';

/** The two **sung** music category tags — what {@link musicKindOf} reports. */
export const MUSIC_CATEGORIES = ['cover', 'original'] as const;

export type MusicKind = (typeof MUSIC_CATEGORIES)[number];

/**
 * The categories that put a stream in the **music slice** — the population every music
 * surface reads (`getMusicCatalog`, the nightly `music_songs` rollup, the partial index
 * `streams_music_recent_idx`). Wider than {@link MUSIC_CATEGORIES} because a dance cover is
 * a performance *of a song*: it belongs in that song's lineage on the hub (#187) even though
 * nobody sang it, so it must be in the slice — while `/music`'s catalog list still filters it
 * out with {@link isDance}, because the list is about songs as sung.
 *
 * The three must stay in step (#189): a category here that the SQL predicate or the index
 * misses is a row that silently disappears from a surface.
 */
export const MUSIC_SLICE_CATEGORIES = ['cover', 'original', 'dance'] as const;

/**
 * The kind shown on a music card's badge. Extends the two sung categories with `dance`
 * (踊ってみた) so a dance cover reads 踊ってみた instead of being collapsed into 歌ってみた.
 * Deliberately separate from {@link MusicKind}: the cover/original counts and the sung
 * facets stay two-valued; only the badge is three-valued. Derived by {@link songDisplayKindOf}.
 */
export type MusicDisplayKind = MusicKind | 'dance';

/** ≤ this many minutes counts as a Short even without the `shorts` tag (D6). */
export const SHORTS_MAX_DURATION_MIN = 1;

/** > this many minutes counts as a karaoke live even without the tag (D5). */
export const KARAOKE_MIN_DURATION_MIN = 60;

/**
 * Title words that say a video is a singing stream, or a clip of one. "KARAOKE ON-VOCAL"
 * and "Karaoke Ver." name a released track, so they don't count, and neither does カラオケ
 * alone. Read it with {@link hasKaraokeTitle}, which evens out the letters first.
 */
const KARAOKE_TITLE_SIGNAL =
  /歌枠|カラオケ ?(?:配信|枠)|singing ?stream|unarchived|karaoke(?! ?(?:(?:on|off)[ -]?vocal|ver(?:sion|\.|(?![a-z]))))/i;

/**
 * One music video — a lean projection of a `streams` row joined with its latest
 * `video_stats`. Counts are nullable: uploaders can hide likes/comments, and a
 * hidden count must render as "—", never 0 (hard gate G8).
 */
export interface MusicVideo {
  id: string;
  title: string;
  hostId: string;
  /** Everyone on the video including the host (deduped, sorted). */
  participantIds: string[];
  /** ISO-8601 datetime the video went live. */
  startedAt: string;
  durationMin: number;
  kind: StreamKind;
  tags: string[];
  viewCount: number | null;
  likeCount: number | null;
  commentCount: number | null;
}

/** `original` wins when both category tags are present (ruling D8). */
export function musicKindOf(tags: readonly string[]): MusicKind | null {
  if (tags.includes('original')) return 'original';
  if (tags.includes('cover')) return 'cover';
  return null;
}

/**
 * Platform ceiling for a YouTube Short (3 minutes since 2024-10). A `#shorts`
 * hashtag on a video at or under this length is authoritative uploader intent;
 * on anything longer (measured: 85–218-minute vertical karaoke *live streams*
 * carry the hashtag for feed reach) it cannot mean "this is a Short", because
 * the platform itself caps Shorts at this duration.
 */
export const HASHTAG_SHORTS_MAX_DURATION_MIN = 3;

/** Uploader-declared Shorts marker in the title (`#shorts`, `#Shorts`…). */
const SHORTS_HASHTAG = /#shorts/i;

/**
 * Composite Shorts predicate (ruling D6, amended): the `shorts` tag, OR the
 * ≤1-minute duration heuristic, OR — authoritative uploader intent — a
 * `#shorts` title hashtag on a video within the platform's 3-minute Shorts
 * ceiling (the hashtag alone is NOT trusted on longer videos; see
 * {@link HASHTAG_SHORTS_MAX_DURATION_MIN}).
 */
export function isShorts(video: Pick<MusicVideo, 'tags' | 'durationMin' | 'title'>): boolean {
  return (
    video.tags.includes('shorts') ||
    video.durationMin <= SHORTS_MAX_DURATION_MIN ||
    (SHORTS_HASHTAG.test(video.title) && video.durationMin <= HASHTAG_SHORTS_MAX_DURATION_MIN)
  );
}

/** NFKC, so full-width 「ＫＡＲＡＯＫＥ」 and half-width 「ｶﾗｵｹ」 count too. */
const hasKaraokeTitle = (title: string) => KARAOKE_TITLE_SIGNAL.test(title.normalize('NFKC'));

/**
 * Composite karaoke-live predicate (ruling D5): longer than {@link KARAOKE_MIN_DURATION_MIN},
 * or tagged `singing_stream`.
 *
 * The tag alone isn't enough for a video short enough to be a release that is also tagged a
 * cover, an original or a dance (#624): the classifier puts it on ordinary music videos. Of
 * the 391 videos `/music` hid as karaoke, 350 were at most
 * {@link SONG_RELEASE_MAX_DURATION_MIN} minutes long and none of those looked like a stream;
 * the streams ran 62 minutes or more. The tag still counts when the title says so too, or when
 * the video has no music category (#428).
 */
export function isKaraoke(video: Pick<MusicVideo, 'tags' | 'durationMin' | 'title'>): boolean {
  if (video.durationMin > KARAOKE_MIN_DURATION_MIN) return true;
  if (!video.tags.includes('singing_stream')) return false;
  return (
    video.durationMin > SONG_RELEASE_MAX_DURATION_MIN ||
    hasKaraokeTitle(video.title) ||
    !MUSIC_SLICE_CATEGORIES.some((category) => video.tags.includes(category))
  );
}

/**
 * Legacy dance-cover format spellings. Since #189 `dance` is a real category, so a repaired
 * row states its nature in the vocabulary; these raw spellings (and the title marker below)
 * still catch rows the classifier labelled before that, which the backfill has not reached.
 * **Measured on the corpus at the time of #189**: the tag was on only ~33% of the dance
 * covers sitting in the music slice (1,034 of them, the rest tagged only `cover` with
 * 踊ってみた in the title), which is why the title remains a fallback signal.
 */
export const DANCE_FORMAT_TAGS: readonly string[] = ['dance', 'dance cover', '踊ってみた'];

const DANCE_TAG_KEYS: ReadonlySet<string> = new Set(
  DANCE_FORMAT_TAGS.map((tag) => normalizeForSearch(tag)),
);

/** Explicit dance-cover declaration in the title — the reliable, high-precision marker. */
const DANCE_TITLE_MARKER = /踊ってみた/;

/**
 * A sung-cover marker. A "歌って踊ってみた" is still a 歌ってみた (they sing), so a title
 * carrying 歌って keeps the video in the catalog even when it also dances — only *pure* dance
 * covers are excluded. (`踊ってみてね` promos for a talent's own original song never contain
 * the exact `踊ってみた` phrase, so they are not caught either.)
 */
const SUNG_COVER_MARKER = /歌って/;

/**
 * True when a video is a **pure** dance cover (踊ってみた, no singing) rather than a sung
 * release. Used to keep dance covers OUT of the `/music` catalog list (a list of songs as
 * sung) and out of a talent's own songs ({@link listSongs}). The song hub keeps them, with a
 * 踊ってみた label, and so does the grid on a talent's music page, so this predicate is never
 * applied inside {@link filterMusicItems}, which they share.
 *
 * Two paths, in order of trust:
 *
 *   1. **The vocabulary** (#189). A row carrying the `dance` category says what it is: pure
 *      dance when it carries no sung category, and a 歌って踊ってみた — which stays in the
 *      catalog — when it carries `cover`/`original` too.
 *   2. **The legacy heuristic**, for rows classified before `dance` existed: a raw dance
 *      spelling or an explicit 踊ってみた title declaration, unless the title also shows
 *      singing (歌って). (`踊ってみてね` promos for a talent's own song never contain the
 *      exact 踊ってみた phrase, so they are not caught either.)
 */
export function isDance(video: Pick<MusicVideo, 'tags' | 'title'>): boolean {
  if (video.tags.includes('dance')) return musicKindOf(video.tags) === null;
  if (SUNG_COVER_MARKER.test(video.title)) return false;
  return (
    video.tags.some((tag) => DANCE_TAG_KEYS.has(normalizeForSearch(tag))) ||
    DANCE_TITLE_MARKER.test(video.title)
  );
}

/**
 * The badge kind to display for a music video. A dance cover (踊ってみた) wins over the ambiguous
 * `cover`/`original` category tag it also carries, so it reads 踊ってみた rather than 歌ってみた;
 * everything else falls back to its stored {@link musicKindOf} category (`original` when both
 * category tags are present, per ruling D8), defaulting to `cover`. Display-only — never used for
 * membership, faceting, or the cover/original counts, which stay in the two-value vocabulary.
 */
export function songDisplayKindOf(video: Pick<MusicVideo, 'tags' | 'title'>): MusicDisplayKind {
  if (isDance(video)) return 'dance';
  return musicKindOf(video.tags) ?? 'cover';
}

/**
 * Longest plausible runtime (minutes) for a released cover/original song video.
 * Measured on the full corpus (#218): genuine single-song releases top out at
 * 13 minutes, while every cover/original row at 15+ minutes is a karaoke live
 * whose title carries an explicit release signal (歌ってみた …). A longer video
 * WITHOUT such a signal is a stream ABOUT a song — typically betrayed only by
 * the promo 楽曲配信リンク boilerplate in its description — never the release.
 */
export const SONG_RELEASE_MAX_DURATION_MIN = 14;

/**
 * Title phrases that self-announce a *song release* (not merely music-adjacent
 * content — dance/`MV`/`cover` alone match ホロライブ boilerplate and COVER Corp
 * credits and would over-match ~10×). Shared literal list so the repair
 * harness's SQL `~*` pattern and the unit-tested JS regex can never drift: both
 * are the same alternation of literals, a dialect-neutral regex subset.
 * Measured on the PROD-restored DB: 132 non-music rows carry one of these.
 * (Moved here from `scripts/_repair-tags` so ingestion can share it, #218.)
 */
export const TITLE_MUSIC_SIGNALS: readonly string[] = [
  '歌ってみた',
  'うたってみた',
  '歌みた',
  'オリジナル曲',
  'オリ曲',
  'original song',
  'official mv',
  'official music video',
];

/** The shared alternation source — used verbatim by SQL `~*` and the JS regex. */
export const TITLE_MUSIC_SIGNAL_PATTERN = TITLE_MUSIC_SIGNALS.join('|');

const TITLE_MUSIC_SIGNAL_RE = new RegExp(TITLE_MUSIC_SIGNAL_PATTERN, 'i');

/** True when a title self-announces a song release. */
export function hasTitleMusicSignal(title: string): boolean {
  return TITLE_MUSIC_SIGNAL_RE.test(title);
}

/**
 * True when a title self-announces a *released performance* — a sung release (above) or an
 * explicit 踊ってみた. Used by the duration guard so a long video that plainly declares what
 * it is keeps its category, while a long one that only smells musical does not (#189).
 */
function hasTitleReleaseSignal(title: string): boolean {
  return hasTitleMusicSignal(title) || DANCE_TITLE_MARKER.test(title);
}

/**
 * The categories the duration guard polices. `dance` joins the sung pair (#189): a released
 * dance cover is a single song's worth of video too, so a long one is a *stream* about dancing
 * rather than a release, and letting it in would mint song hubs out of dance streams. Its
 * release signal is the 踊ってみた declaration, added to the title-signal check below.
 */
const MUSIC_CATEGORY_SET: ReadonlySet<string> = new Set([...MUSIC_SLICE_CATEGORIES]);
const STREAM_CATEGORY_SET: ReadonlySet<string> = new Set(STREAM_CATEGORIES);

/**
 * Compare a tag the way `normalizeTags` will store it: trimmed and lower-cased. The guards
 * run on Gemini's raw tags, before that normalisation, so a `Cover` must count as `cover`
 * here — otherwise it slips past the guard and is stored as `cover` anyway (#356).
 */
const categoryKey = (tag: string): string => tag.trim().toLowerCase();
const isMusicCategoryTag = (tag: string): boolean => MUSIC_CATEGORY_SET.has(categoryKey(tag));

/**
 * Deterministic backstop for the LLM classifier (#218): a video longer than
 * {@link SONG_RELEASE_MAX_DURATION_MIN} whose title does NOT self-announce a
 * release cannot be a `cover`/`original`/`dance` — the classifier latches onto song
 * streaming-service links in description boilerplate and mislabels ordinary
 * live streams. Strips the music categories from such a tag set (leaving all
 * other tags intact) and falls back to `other` when no main category remains,
 * so the result is always a valid tag set. Everything else passes through
 * unchanged — short videos and title-signalled long karaoke are never touched.
 *
 * Exported for its own tests and to document the rule in isolation. An ingestion
 * or repair path must call {@link applyMusicCategoryGuards} instead, which runs
 * every guard — calling this one directly silently skips the others.
 */
export function stripImplausibleMusicCategories(
  tags: readonly string[],
  video: { title: string; durationMin: number },
): string[] {
  if (!tags.some(isMusicCategoryTag)) return [...tags];
  if (video.durationMin <= SONG_RELEASE_MAX_DURATION_MIN) return [...tags];
  if (hasTitleReleaseSignal(video.title)) return [...tags];

  return stripMusicCategories(tags);
}

/**
 * A title that declares the video performs only PART of a song — the ruling of #280.
 *
 * DELIBERATELY NARROW. The policy this replaces was "casual clips are not releases",
 * which would have swept in 生歌 (unmixed vocals), 一発撮り (one take), MIXなし,
 * 推しカメラ/FanCam (an alternate camera angle on a live) and 公式切り抜き — measured
 * on production, ~150 videos that are **real performances of the whole song**, differing
 * only in how the audio was finished or which camera shot it. The line that actually
 * matters is not "is it a polished release" but "did they perform the whole song", and
 * only 「サビだけ」/「サビのみ」 says out loud that they did not. The catalog's separation
 * of this material is the Shorts facet's job (they are all ≤1 minute), not the
 * classifier's.
 */
const FRAGMENT_TITLE_MARKER = /サビだけ|サビのみ/;

/** Drop the music categories, keeping the tag set valid (`other` when nothing remains). */
function stripMusicCategories(tags: readonly string[]): string[] {
  const stripped = tags.filter((tag) => !isMusicCategoryTag(tag));
  if (!stripped.some((tag) => STREAM_CATEGORY_SET.has(categoryKey(tag)))) stripped.push('other');
  return stripped;
}

/**
 * Deterministic backstop #2 (#280): a video whose title declares it performs only a
 * FRAGMENT of a song is not a release of that song, so it must not mint or join a song
 * hub. Prompt-level wording alone could not settle this — the failure that started it
 * was the classifier labelling videos *of the same series* inconsistently, which is
 * exactly what a deterministic rule fixes and a prompt does not.
 *
 * The fragment declaration **outranks a release declaration**: 「#SUPER DUPER サビだけ
 * 歌ってみた！」 claims both, and 「サビだけ」 is the more specific fact.
 *
 * Same caveat as the guard above: ingestion paths call
 * {@link applyMusicCategoryGuards}, never this directly.
 */
export function stripFragmentMusicCategories(
  tags: readonly string[],
  video: { title: string },
): string[] {
  if (!tags.some(isMusicCategoryTag)) return [...tags];
  if (!FRAGMENT_TITLE_MARKER.test(video.title)) return [...tags];
  return stripMusicCategories(tags);
}

/**
 * Every deterministic music-category guard, in one call — the single choke point every
 * ingestion and repair path goes through (`extractStreamMetadata`). Composed here rather
 * than at the call site so a future path cannot pick up one guard and miss the other.
 */
export function applyMusicCategoryGuards(
  tags: readonly string[],
  video: { title: string; durationMin: number },
): string[] {
  return stripFragmentMusicCategories(stripImplausibleMusicCategories(tags, video), video);
}

/**
 * Normalize text for search matching: NFKC (full/half-width, compatibility
 * forms), lower-case, katakana → hiragana (U+30A1–U+30F6 shifted down by 0x60),
 * whitespace collapsed. Applied to both sides of every match.
 */
export function normalizeForSearch(text: string): string {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[ァ-ヶ]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60))
    .replace(/\s+/g, ' ')
    .trim();
}

/** Shorts facet: excluded by default, or the only thing shown, or mixed in. */
export type ShortsFacet = 'exclude' | 'only' | 'include';

/**
 * The full facet/search state of the catalog — the URL is the single source of
 * truth for this object; every field optional so `{}` is the default view.
 */
export interface MusicFilter {
  /** Free-text search over title, tags, and participant talent names. */
  q?: string;
  type?: MusicKind;
  mode?: StreamKind;
  /** Default 'exclude' (D6). */
  shorts?: ShortsFacet;
  /** Include karaoke lives (default false — excluded, D5). */
  karaoke?: boolean;
  branch?: BranchId;
}

const branchOfTalent = (talent: Talent | undefined): BranchId | undefined =>
  talent ? GENERATION_BRANCH[talent.generation] : undefined;

/** Searchable name text for one talent (romanized + JP, pre-normalized). */
const talentSearchText = (talent: Talent): string =>
  normalizeForSearch(`${talent.name} ${talent.nameJp ?? ''}`);

/**
 * Build the free-text predicate shared by the results and the facet counts, so the two
 * can never disagree. Name text is normalized once per talent; a blank query matches all.
 * `songVideoIds` are videos of the songs the query found, which match under any spelling.
 */
function createQueryMatcher(
  q: string | undefined,
  byId: ReadonlyMap<string, Talent>,
  songVideoIds: ReadonlySet<string>,
): (video: MusicVideo) => boolean {
  const query = q ? normalizeForSearch(q) : '';
  if (!query) return () => true;

  const nameText = new Map<string, string>();
  for (const [id, talent] of byId) nameText.set(id, talentSearchText(talent));

  return (video) => {
    if (songVideoIds.has(video.id)) return true;
    const names = video.participantIds
      .map((id) => nameText.get(id))
      .filter((text): text is string => text !== undefined)
      .join(' ');
    return normalizeForSearch(`${video.title} ${video.tags.join(' ')} ${names}`).includes(query);
  };
}

const NO_VIDEOS: ReadonlySet<string> = new Set();

/** A filter that can't hold a search. */
export type MusicView = MusicFilter & { q?: undefined };

/**
 * A filter that can hold a search needs the ids from `videoIdsOfSongs`, so a page
 * can't forget them.
 */
type FilterArgs =
  | [filter: MusicView, roster: readonly Talent[]]
  | [filter: MusicFilter, roster: readonly Talent[], songVideoIds: ReadonlySet<string>];

/**
 * Apply the whole facet/search state to the catalog in memory (ruling D1). For a
 * search, pass the same `songVideoIds` to {@link buildFacetCounts}.
 *
 * Branch and name matching need the roster; pass the same `Talent[]` the page
 * already loads. A video whose host is unknown to the roster fails a branch
 * filter (rather than leaking through) and simply contributes no name text.
 */
export function filterMusicItems(
  videos: readonly MusicVideo[],
  ...[filter, roster, songVideoIds = NO_VIDEOS]: FilterArgs
): MusicVideo[] {
  const byId = new Map(roster.map((talent) => [talent.id, talent]));
  const matchesQuery = createQueryMatcher(filter.q, byId, songVideoIds);
  const shorts = filter.shorts ?? 'exclude';

  return videos.filter((video) => {
    if (filter.type && musicKindOf(video.tags) !== filter.type) return false;
    if (filter.mode && video.kind !== filter.mode) return false;

    const short = isShorts(video);
    if (shorts === 'exclude' && short) return false;
    if (shorts === 'only' && !short) return false;

    if (!filter.karaoke && isKaraoke(video)) return false;

    if (filter.branch) {
      const branch = branchOfTalent(byId.get(video.hostId));
      if (branch !== filter.branch) return false;
    }

    return matchesQuery(video);
  });
}

/** Catalog page size (UI spec §3.1). */
/**
 * The songs in one view of a talent's videos: everything that view shows except dance
 * covers without singing. The default view also leaves out Shorts and karaoke. Their
 * page and the 歌 tab of their music page both pick from this, so they can't disagree.
 */
export function listSongs(videos: readonly MusicVideo[], view: MusicView = {}): MusicVideo[] {
  // Views here have no search text or branch, so the roster isn't needed.
  return filterMusicItems(videos, view, []).filter((video) => !isDance(video));
}

/**
 * What `/music?branch=…` lists, in the order of `videos`: a branch's songs without dance
 * covers, Shorts and karaoke. Its page shows the first few and links there (#651).
 */
export function listBranchSongs(
  videos: readonly MusicVideo[],
  branch: BranchId,
  roster: readonly Talent[],
): MusicVideo[] {
  return filterMusicItems(videos, { branch }, roster).filter((video) => !isDance(video));
}

export const MUSIC_PAGE_SIZE = 24;

export interface Paged<T> {
  items: T[];
  /** The clamped 1-based page actually shown (GWT 10: `?page=9999` clamps). */
  page: number;
  totalPages: number;
  totalCount: number;
}

/**
 * Slice one page out of an already-filtered list. Out-of-range, non-finite, and
 * sub-1 page numbers clamp into `[1, totalPages]`; an empty list is one empty
 * page (so the pager renders nothing rather than "page 1 of 0").
 *
 * Generic in the item type: the song collection pages the same way over a
 * different object, and the clamping rules are a property of paging, not of
 * videos.
 */
export function paginate<T>(
  videos: readonly T[],
  page: number,
  perPage: number = MUSIC_PAGE_SIZE,
): Paged<T> {
  const size = Number.isFinite(perPage) ? Math.max(1, Math.trunc(perPage)) : MUSIC_PAGE_SIZE;
  const totalCount = videos.length;
  const totalPages = Math.max(1, Math.ceil(totalCount / size));
  const requested = Number.isFinite(page) ? Math.trunc(page) : 1;
  const clamped = Math.min(Math.max(requested, 1), totalPages);
  const start = (clamped - 1) * size;
  return {
    items: videos.slice(start, start + size),
    page: clamped,
    totalPages,
    totalCount,
  };
}

/**
 * Counts the facet bar shows next to each choice — each figure answers "how
 * many results if I set *this* dimension to *that value*, keeping everything
 * else as-is". `karaokeAdditional`/`shortsAdditional` are deltas ("include
 * karaoke lives (+N)"), matching the toggle copy in the UI spec.
 */
export interface MusicFacetCounts {
  type: Record<MusicKind, number>;
  mode: Record<StreamKind, number>;
  branch: Record<BranchId, number>;
  shortsOnly: number;
  /** How many more items appear when Shorts are mixed in. */
  shortsAdditional: number;
  /** How many more items appear when karaoke lives are included. */
  karaokeAdditional: number;
  /**
   * How many more items appear only when Shorts *and* karaoke lives are both
   * included: karaoke Shorts, which neither choice reveals by itself.
   */
  bothAdditional: number;
}

/**
 * Count every facet choice in **one pass**. A video counts toward a choice when it passes
 * every *other* active dimension, so each video needs its failing dimensions only: none
 * means it counts everywhere, exactly one means it counts in that dimension alone. The
 * text match is the costly part; it runs last and at most once per video.
 */
export function buildFacetCounts(
  videos: readonly MusicVideo[],
  ...[filter, roster, songVideoIds = NO_VIDEOS]: FilterArgs
): MusicFacetCounts {
  const byId = new Map(roster.map((talent) => [talent.id, talent]));
  const matchesQuery = createQueryMatcher(filter.q, byId, songVideoIds);
  const shorts = filter.shorts ?? 'exclude';

  const counts: MusicFacetCounts = {
    type: { cover: 0, original: 0 },
    mode: { solo: 0, collab: 0 },
    branch: { JP: 0, EN: 0, ID: 0 },
    shortsOnly: 0,
    shortsAdditional: 0,
    karaokeAdditional: 0,
    bothAdditional: 0,
  };

  for (const video of videos) {
    const kind = musicKindOf(video.tags);
    const branch = branchOfTalent(byId.get(video.hostId));
    const short = isShorts(video);
    const karaoke = isKaraoke(video);

    const typeFails = filter.type !== undefined && kind !== filter.type;
    const modeFails = filter.mode !== undefined && video.kind !== filter.mode;
    const branchFails = filter.branch !== undefined && branch !== filter.branch;
    const shortsFails = (shorts === 'exclude' && short) || (shorts === 'only' && !short);
    const karaokeFails = !filter.karaoke && karaoke;

    const failures =
      Number(typeFails) +
      Number(modeFails) +
      Number(branchFails) +
      Number(shortsFails) +
      Number(karaokeFails);
    const bothHidden = failures === 2 && short && shortsFails && karaokeFails;
    if ((failures > 1 && !bothHidden) || !matchesQuery(video)) continue;
    if (bothHidden) {
      counts.bothAdditional += 1;
      continue;
    }

    const passesAll = failures === 0;
    if (kind && (passesAll || typeFails)) counts.type[kind] += 1;
    if (passesAll || modeFails) counts.mode[video.kind] += 1;
    if (branch && (passesAll || branchFails)) counts.branch[branch] += 1;
    if (short && (passesAll || shortsFails)) {
      // Including Shorts adds exactly the Shorts, so both figures are the same set.
      counts.shortsOnly += 1;
      counts.shortsAdditional += 1;
    }
    if (karaoke && (passesAll || karaokeFails)) counts.karaokeAdditional += 1;
  }

  return counts;
}

/**
 * Format/boilerplate tags observed in the music slice that are *not* song
 * names (measured co-occurrence: 歌ってみた 334, 踊ってみた 205, dance 142,
 * MV 137…). Category tags are stopped separately via `STREAM_CATEGORIES`-style
 * entries passed by the caller; this list is the residue the categories miss.
 *
 * Every entry is verified against the local PROD-restored DB before joining
 * the list: on each carrying video the *real* song name is a different tag
 * (or there is genuinely no single song), so stopping the entry can only
 * improve grouping — it never erases a legitimate title (issue #199 records
 * the audit). Matching is exact (via `normalizeForSearch`), so near-misses
 * like the real songs "ANIMA" or "Animal" are unaffected by "anime" — and the
 * "…ソング"/"…DANCE" families stay intact even though the list stops several
 * entries containing those words (#278).
 *
 * Some carriers have no other tag, so stopping the entry leaves them with no
 * song hub at all. That is the honest outcome, not a regression: a video whose
 * only "song name" was `Teaser` never had a hub to lose, and one filed under a
 * *work* name was in the wrong hub — no hub beats a hub that merges six
 * different songs.
 */
export const NON_SONG_FORMAT_TAGS: readonly string[] = [
  '歌ってみた',
  '踊ってみた',
  'dance',
  'dance cover',
  'mv',
  'music video',
  'original anime mv',
  'original song',
  'オリジナル曲',
  'オリ曲',
  'カバー',
  '歌枠',
  'live',
  'ライブ',
  '3dライブ',
  // Release-format markers that leaked into the song-name slot (#199): the
  // measured uses all carry the actual title as a sibling tag ("【Animation MV】
  // ファッションビート" → tags ["original","ファッションビート","Animation MV"]).
  'animation',
  'animation mv',
  'anime mv',
  'anime',
  'アニメ',
  'anime song',
  'anime songs',
  'official music video',
  'original mv',
  'original song mv',
  'オリジナルmv',
  'オリジナルソング',
  'オリジナル楽曲',
  'ときのそらオリジナル楽曲',
  // Occasion/format words the classifier used as sub-tags on music-adjacent
  // videos — descriptions of the video, never titles of a song (#199).
  'outfit reveal',
  'anniversary',
  '推しカメラ',
  '歌番組',
  '新mv公開中!',
  '歌ってみたショート',
  // Unit/group names: the roster stoplist covers individual talents only
  // (FUWAMOCO's roster rows are Fuwawa/Mococo), so duo and generation names
  // fall through to the song-name slot and mint fake hubs (#199).
  'fuwamoco',
  'soraz',
  'regloss',
  'flow glow',
  // Format/release markers appended by normalize-tags' recurring-bracket-series
  // step (present in `tags` but not `raw_tags`), which the stoplist could not
  // see (#209). Only the *format-word* population is stopped — the same step
  // also appends real song titles (爆ラブ＋ケミストリー, ずうっといっしょ!…),
  // so a blanket "series tags are never songs" rule would erase legit hubs.
  // Audit (local PROD-restored DB): stopping all of these strips a song tag
  // from 31 music rows and orphans exactly one — a 【新曲】 announcement short
  // with no title tag — so no real song title is ever erased.
  '手書き',
  '手描き',
  '手描きアニメ',
  'official mv',
  'cover mv',
  'アニメmv',
  'original song+mv',
  'short cover',
  'english cover',
  'official lyric music video',
  'フルアニメーションmv',
  'holo*27 mv',
  '歌って踊ってみた',
  'アカペラ',
  'アカペラで',
  'a cappella',
  '1st album収録曲',
  '2nd album 収録曲',
  'sign収録',
  '新曲',
  '一発録り',
  'ライブ切り抜き',
  '公式切り抜き',
  'fancam ver.',
  'anya fancam ver.',
  'new cover | フルver.公開中!',
  // BGM/soundtrack format words (#211) — work-BGM compilations and OSTs in the
  // song-name slot. 作業用BGM arrives via BOTH routes (LLM raw output and the
  // bracket-series append); BGM / Original Soundtrack are LLM-raw. Audited like
  // #209: the one carrier with a real title keeps it as a sibling (感触), the
  // rest are compilations with no single song. GHOST / Lost my music are real
  // songs and unaffected (exact match).
  '作業用bgm',
  'bgm',
  'original soundtrack',
  // WORK / SERIES names (#278) — the most harmful class, because they do not
  // merely fail to be a song: they merge *different* songs into one hub and so
  // destroy the very thing a song hub means. `Love Live!` carried 愛♡スクリ〜ム！,
  // 輝夜の城で踊りたい, それは僕たちの奇跡, START:DASH!!, Hello,星を数えて and
  // もぎゅっと"love"で接近中! as one "song"; `ニコニコ動画組曲メドレー` is a cover
  // series whose entries are エアーマンが倒せない, 鳥の詩, アンインストール…
  'love live!',
  'ラブライブ!',
  'ニコニコ動画組曲メドレー',
  '儒烏風亭らでん #shorts',
  // Release-format markers, the same class as #199's — the real title rides
  // along as a sibling tag (MUSE / Escalate for `Original Song 3D MV`,
  // MOON PRIDE / 色彩のブルース for `3D LIVE映像`, Departure for `Teaser`).
  // A medley is not a song either: it has no single title to be a hub for.
  'original song 3d mv',
  '3d live映像',
  'teaser',
  'ep trailer',
  'medley',
  'noefure medley',
  'area15 original song medley',
  'ホロオリ曲メドレーver.2',
  'ホロオリ曲メドレーver.3',
  'ホロライブメドレー',
  'theme song',
  'my new song',
  'アニメソング',
  // Occasion / event names — descriptions of *when* a video happened.
  '1周年記念',
  '2周年記念',
  '5周年',
  'holox3周年',
  'regloss 3d live',
  'ホロライブ大運動会',
  'ホロライブ歌うま大賞',
  '有馬記念',
];

/**
 * Build the normalized stoplist that separates song-name tags from everything
 * else. Callers supply the category vocabulary (`STREAM_CATEGORIES`), any
 * series tags (`KNOWN_SERIES` names — passed in so `src/domain` never imports
 * ingestion code), and the roster; talent display names in either language are
 * never song names. Comparison is via `normalizeForSearch`, so case and width
 * variants are stopped too.
 */
export function buildSongTagStoplist(options: {
  categories: readonly string[];
  /** Only the identity + names are read, so a lean projection (e.g. the nightly job's) suffices. */
  roster: readonly Pick<Talent, 'id' | 'name' | 'nameJp'>[];
  seriesTags?: readonly string[];
}): ReadonlySet<string> {
  const stoplist = new Set<string>();
  for (const entry of options.categories) stoplist.add(normalizeForSearch(entry));
  for (const entry of NON_SONG_FORMAT_TAGS) stoplist.add(normalizeForSearch(entry));
  for (const entry of options.seriesTags ?? []) stoplist.add(normalizeForSearch(entry));
  for (const talent of options.roster) {
    stoplist.add(normalizeForSearch(talent.name));
    if (talent.nameJp) stoplist.add(normalizeForSearch(talent.nameJp));
    stoplist.add(normalizeForSearch(talent.id));
  }
  stoplist.delete('');
  return stoplist;
}

/**
 * The song-name tags of one video: its tags minus the stoplist. Usually 0 or 1
 * entries (tags cap at 3: up to 2 categories + 1 song name). Empty for the
 * ~1.8% of music videos with no song tag — those stay in the catalog but get
 * no "see other covers" hub link (Strict Lead note 6).
 */
export function songTagsOf(
  video: Pick<MusicVideo, 'tags'>,
  stoplist: ReadonlySet<string>,
): string[] {
  return video.tags.filter((tag) => !stoplist.has(normalizeForSearch(tag)));
}

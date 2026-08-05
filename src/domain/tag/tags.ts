/**
 * Controlled vocabulary for stream `tags`.
 *
 * Tags power the timeline's filter chips, which match by *exact string* (see
 * `collectTags` / `filterStreamsByTags` in `./timeline.ts`). Free-form tags from
 * the LLM therefore fragment the chip set three ways: vocabulary drift
 * (`gaming_stream` vs `game_stream` vs `gameplay_stream`), translation drift
 * (`SFC` vs `snes`, `金策` vs `economy`), and miscategorisation (a horse-race
 * betting stream tagged `gaming_stream`).
 *
 * The countermeasure is a small, fixed taxonomy plus a defensive normaliser:
 *
 *   - 1–2 MAIN CATEGORY tags, drawn from `STREAM_CATEGORIES`.
 *   - optional specific SUB-TAGS (a game / work / project name), normalised by
 *     the LLM to a single canonical official name (e.g. `Minecraft`).
 *   - at most `MAX_TAGS` items total.
 *
 * The semantic work (choosing categories, canonicalising names, dropping SEO
 * noise) is done in the LLM prompt; `normalizeTags` is the deterministic safety
 * net at the trust boundary that enforces the *structural* invariants so a
 * disobedient model can never corrupt the chip vocabulary.
 */

/**
 * The fixed set of main-category tags. The LLM must pick 1–2 of these.
 *
 * `dance` (踊ってみた) is a category, not a sub-tag (#189): a dance cover is a performance
 * of a song, not a sung release, so labelling it `cover` put it in the 歌ってみた catalog.
 * A video where the talent both sings and dances carries **both** `cover` and `dance`.
 */
export const STREAM_CATEGORIES = [
  'game',
  'singing_stream',
  'cover',
  'original',
  'dance',
  'chatting',
  '3d',
  'asmr',
  'shorts',
  'other',
] as const;

export type StreamCategory = (typeof STREAM_CATEGORIES)[number];

/** Total tags (categories + sub-tags) kept on a stream. */
export const MAX_TAGS = 3;
/** Most main-category tags kept on a stream. */
export const MAX_CATEGORIES = 2;

/** lowercased category -> canonical spelling. */
const CATEGORY_LOOKUP = new Map<string, StreamCategory>(STREAM_CATEGORIES.map((c) => [c, c]));

/**
 * Abstract / SEO / format boilerplate that must never become a tag. Matched
 * case-insensitively against the whole (trimmed) tag. Talent *ids* are stripped
 * separately via the `selfIds` argument; talent display names are handled by the
 * prompt (we don't carry the roster here to keep this module dependency-free).
 */
const BANNED_TAGS = new Set<string>([
  'hololive',
  'ホロライブ',
  'vtuber',
  'ブイチューバー',
  'ゲーム実況',
  '実況',
  '配信',
  '生配信',
  'ライブ配信',
  'stream',
  'live',
  'livestream',
  'live_stream',
  'gaming',
  'gaming_stream',
  'game_stream',
  'gameplay',
  'gameplay_stream',
  'collab',
  'collab_stream',
  'movie_stream',
]);

export function isStreamCategory(value: string): value is StreamCategory {
  return CATEGORY_LOOKUP.has(value.toLowerCase());
}

/**
 * Deterministically coerce a raw tag list into the controlled vocabulary:
 *
 *   1. trim, drop empties, drop banned/SEO words and the stream's own talent ids,
 *      de-duplicate case-insensitively (first spelling wins).
 *   2. split into canonical categories (spelling normalised) and sub-tags
 *      (original casing preserved so `Minecraft`/`Dragon Quest VI` survive).
 *   3. guarantee ≥1 category (fall back to `other`), cap categories at
 *      `MAX_CATEGORIES`, then fill remaining slots with sub-tags up to `MAX_TAGS`.
 *
 * `selfIds` are talent ids on the stream (host + participants); any tag equal to
 * one is dropped (a talent's own id is never a useful topical tag).
 */
export function normalizeTags(raw: readonly string[], selfIds: readonly string[] = []): string[] {
  const self = new Set(selfIds.map((s) => s.trim().toLowerCase()));
  const categories: StreamCategory[] = [];
  const subtags: string[] = [];
  const seen = new Set<string>();

  for (const rawTag of raw) {
    const tag = rawTag.trim();
    if (!tag) continue;
    const lower = tag.toLowerCase();
    if (seen.has(lower)) continue;
    if (BANNED_TAGS.has(lower)) continue;
    if (self.has(lower)) continue;
    seen.add(lower);

    const canonical = CATEGORY_LOOKUP.get(lower);
    if (canonical) {
      if (!categories.includes(canonical)) categories.push(canonical);
    } else {
      subtags.push(tag);
    }
  }

  const cats: StreamCategory[] = categories.slice(0, MAX_CATEGORIES);
  if (cats.length === 0) cats.push('other');

  const room = Math.max(0, MAX_TAGS - cats.length);
  return [...cats, ...subtags.slice(0, room)];
}

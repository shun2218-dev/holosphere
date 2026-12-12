/**
 * Tags that say how a stream is run, not what it is about (#380): 「初見」, 「同時視聴」,
 * 「雑談」, 「耐久」, 「コラボ」. A talent's "games and topics" card counts only what
 * they played or talked about, so these are left out of it.
 *
 * Display-side only. The tag pipeline keeps these tags on a stream, and the tag
 * pages still list them; this list only decides what the games card counts.
 * Matched by `formatKey`: `normalizeTagKey` (NFKC, lower case, no spaces) with
 * hyphens, underscores, dots and 「・」 dropped too, so 「初見 プレイ」 and
 * 「初見プレイ」, and `watch party`, `watch-party` and `watch_party`, are each one
 * key. Matched whole, never as a part of a tag:
 * 「初見殺し」 is a name, not a format.
 */
import { BRACKET_STOPWORDS, normalizeTagKey } from '@/ingestion/tags';

/** Format words beyond `BRACKET_STOPWORDS`, which already has 歌枠, 雑談, 耐久, コラボ, 告知… */
const MORE_FORMAT_TAGS: readonly string[] = [
  // First play.
  '初見',
  '初見プレイ',
  '完全初見',
  '初見実況',
  // Watching something together.
  '同時視聴',
  '同時視聴枠',
  'ミラー配信',
  'watchalong',
  'watchparty',
  'ウォッチパーティー',
  // How the stream is shot or kept.
  '縦型',
  '縦型配信',
  'vertical',
  '生配信',
  '配信',
  'live',
  'アーカイブ',
  'メン限',
  'メンバー限定',
  'membersonly',
  // When or how long.
  '朝活',
  'morning',
  '深夜',
  '短時間',
  'endurance',
  // Formats with their own category, in another spelling.
  'karaoke',
  'singing',
  'ゲーム',
  'ゲーム実況',
  '実況',
  'shorts',
  'short',
  // Announcements and gatherings that name no game.
  'event',
  'イベント',
  '記念配信',
  'お知らせ配信',
  'コラボ配信',
  'オフコラボ',
];

/** The key a tag is matched by: separators between words don't count. */
const formatKey = (tag: string): string => normalizeTagKey(tag).replace(/[-_.・‐–—]+/g, '');

const FORMAT_TAG_KEYS: ReadonlySet<string> = new Set(
  [...BRACKET_STOPWORDS, ...MORE_FORMAT_TAGS].map(formatKey),
);

/** True for a tag that is a stream format (「初見」, 「同時視聴」), not a game or topic. */
export function isFormatTag(tag: string): boolean {
  return FORMAT_TAG_KEYS.has(formatKey(tag));
}

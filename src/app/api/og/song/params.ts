/**
 * Parameter parsing for the dynamic song-hub OG image (`GET /api/og/song`,
 * epic #153, issue #178). Pure and free of `next/og` — mirrors how the milestone
 * OG route splits `params.ts` from `route.tsx` — so the validation and the
 * subtitle composition are unit-testable without spinning up Satori.
 *
 * The image is public and built straight from query params, so every field is
 * **clamped and whitelisted**: the title length is bounded (an over-long value
 * can't blow the layout or the render cost), counts are floored non-negative
 * integers or dropped, and `lang` is narrowed to the two supported locales.
 */

export const SONG_OG_SIZE = { width: 1200, height: 630 } as const;

export type SongOgLang = 'en' | 'ja';

export interface SongOgParams {
  /** Song title (never empty — a neutral fallback guarantees a card). */
  title: string;
  /** Cover count, or `null` when absent/invalid (the subtitle then omits it). */
  covers: number | null;
  /** Distinct-singer count, or `null` when absent/invalid. */
  talents: number | null;
  /** Locale for the subtitle words; anything but `ja` is treated as English. */
  lang: SongOgLang;
}

const TITLE_MAX = 80;
/** Guards against an absurd query value blowing the layout (counts are display-only). */
const COUNT_MAX = 99_999;

/** Trim, collapse whitespace, and length-cap a value; appends an ellipsis when truncated. */
function clamp(value: string | null, max: number): string {
  if (!value) return '';
  const trimmed = value.replace(/\s+/g, ' ').trim();
  return trimmed.length > max ? `${trimmed.slice(0, max - 1)}…` : trimmed;
}

/** Parse a non-negative integer count; `null` for missing/invalid/negative input. */
function parseCount(value: string | null): number | null {
  if (value === null || value.trim() === '') return null;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.min(Math.floor(n), COUNT_MAX);
}

export function parseSongOgParams(searchParams: URLSearchParams): SongOgParams {
  // `name` is accepted as an alias so `/api/og/song?name=…` works as a bare smoke test.
  const title = clamp(searchParams.get('title') ?? searchParams.get('name'), TITLE_MAX) || 'Song';
  const covers = parseCount(searchParams.get('covers'));
  const talents = parseCount(searchParams.get('talents'));
  const lang: SongOgLang = searchParams.get('lang') === 'ja' ? 'ja' : 'en';
  return { title, covers, talents, lang };
}

/**
 * Compose the "N covers · M singers" subtitle for the card. Returns `''` when
 * neither count is present, so the route can omit the line entirely.
 */
export function songOgSubtitle(params: Pick<SongOgParams, 'covers' | 'talents' | 'lang'>): string {
  const { covers, talents, lang } = params;
  const parts: string[] = [];
  if (covers !== null) {
    parts.push(lang === 'ja' ? `カバー${covers}本` : covers === 1 ? '1 cover' : `${covers} covers`);
  }
  if (talents !== null) {
    parts.push(lang === 'ja' ? `${talents}名` : talents === 1 ? '1 singer' : `${talents} singers`);
  }
  return parts.join(' · ');
}

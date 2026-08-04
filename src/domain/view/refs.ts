/**
 * View models — the serializable shape an **object** takes on screen.
 *
 * Every board that shows a talent has been re-declaring the same three fields
 * (`talentId` / `talentName` / `talentColor`) on its own row type, and every
 * component that links a video has been re-writing the YouTube watch URL (ten
 * copies before this module) and the unknown-talent fallback color (five).
 * That duplication is what made the same object render differently — and link
 * differently, or not at all — depending on which board you were looking at.
 *
 * A *Ref* is the minimum an object needs to be **shown and reached**: identity,
 * display name, and how to open it. Boards compose refs instead of restating
 * their fields, so adding navigation (Phase 2) or changing a URL (Phase 4)
 * happens in one place.
 *
 * Like the rest of `src/domain` this is pure and framework-free — no React, no
 * DOM, no Next.js. See `docs/OOUI_MODEL.md` §7 for where this sits in the
 * layering.
 */

/** Dot color for a video whose host is not in the roster (an ingested id we have no talent row for). */
export const UNKNOWN_TALENT_COLOR = '#a1a1aa';

/** A talent as shown on screen: brand dot, display name, and how to open their page. */
export interface TalentRef {
  /** Roster slug (`pekora`) — the id every talent URL is built from. */
  id: string;
  /** Locale-resolved display name; falls back to the id when the roster has no row. */
  name: string;
  /** Brand/oshi-mark color (hex) for the leading dot. */
  color: string;
  /**
   * Internal path to this talent's page. Absent means "render as plain text" —
   * which is correct in exactly one place: a talent's *own* page, where linking
   * to the page you are on is noise. Everywhere else it must be set, because a
   * talent you can see but cannot open is the dead end this refactor exists to
   * remove (`docs/OOUI_MODEL.md` §4).
   *
   * It is a **field, not a component concern**: building it needs the request
   * locale, and letting each board assemble its own URL is how ten copies of the
   * YouTube watch URL happened.
   */
  href?: string;
}

/**
 * A video as shown on screen. Carries an **external** `watchUrl` rather than an
 * internal href on purpose: HoloSphere deliberately has no per-video page, so
 * selecting a video means opening it on YouTube (`docs/OOUI_MODEL.md` §3.3).
 */
export interface VideoRef {
  /** YouTube video id. */
  id: string;
  title: string;
  /** Absolute YouTube watch URL — always external. */
  watchUrl: string;
}

/**
 * A song as shown on screen. `key` is the canonical, alias-folded song key its
 * hub is addressed by; `displayName` is the spelling to print, which is not
 * derivable from the key (the key is lowercased and hyphenated).
 */
export interface SongRef {
  key: string;
  displayName: string;
  /** Internal path to this song's hub. Absent means "render as plain text" (see {@link TalentRef.href}). */
  href?: string;
}

/** The source fields a roster row contributes to a {@link TalentRef} (a `Talent`, or a localized projection of one). */
export interface TalentRefSource {
  name?: string | null;
  color?: string | null;
}

/**
 * Build a {@link TalentRef} for `id`, degrading gracefully when the roster has
 * no row for it.
 *
 * The fallbacks are the ones the pages already applied by hand: an unknown
 * host shows its raw id (better than an empty label — the id is a readable
 * slug) and the neutral {@link UNKNOWN_TALENT_COLOR}. Callers pass a
 * **locale-resolved** source, because name localization needs the request's
 * locale and this module is deliberately locale-free.
 */
export function talentRef(id: string, source?: TalentRefSource | null, href?: string): TalentRef {
  return {
    id,
    name: source?.name || id,
    color: source?.color || UNKNOWN_TALENT_COLOR,
    ...(href ? { href } : {}),
  };
}

/** Absolute YouTube watch URL for a video id. The single definition site for this URL shape. */
export function watchUrl(videoId: string): string {
  return `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`;
}

/** Build a {@link VideoRef}, deriving the watch URL so no caller assembles it. */
export function videoRef(id: string, title: string): VideoRef {
  return { id, title, watchUrl: watchUrl(id) };
}

/** Build a {@link SongRef}. */
export function songRef(key: string, displayName: string, href?: string): SongRef {
  return { key, displayName, ...(href ? { href } : {}) };
}

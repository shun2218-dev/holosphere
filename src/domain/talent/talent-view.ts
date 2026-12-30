/**
 * The presentations of the talent collection.
 *
 * A collection may be shown several ways — as a directory, as a collaboration
 * map, as an activity dashboard — and a presentation is **never its own route**
 * (`docs/OOUI_MODEL.md` §3). The two that used to be routes (`/orbit`,
 * `/analytics`) are `?view=` values here, and both old paths 308 to them.
 */

/** In the switch's order (#641). */
export const TALENT_VIEWS = ['roster', 'activity', 'collab'] as const;

export type TalentView = (typeof TALENT_VIEWS)[number];

/** The presentation shown when `?view=` is absent — the plain directory. */
export const DEFAULT_TALENT_VIEW: TalentView = 'roster';

/**
 * Parse `?view=`. An unknown or absent value falls back to the roster rather
 * than 404ing: a typo in a shared link should still show the collection.
 */
export function parseTalentView(value: string | string[] | undefined): TalentView {
  const first = Array.isArray(value) ? value[0] : value;
  return TALENT_VIEWS.includes(first as TalentView) ? (first as TalentView) : DEFAULT_TALENT_VIEW;
}

/**
 * Href for one presentation. The default serializes to the **bare** collection
 * path — the same "defaults are absent" invariant the music codec pins, so the
 * canonical URL of the collection has no query string.
 */
export function talentViewHref(lang: string, view: TalentView): string {
  return view === DEFAULT_TALENT_VIEW ? `/${lang}/talents` : `/${lang}/talents?view=${view}`;
}

/**
 * The collab view with one talent in the middle of its map (#418): `?talent=` is
 * the state, so the link can be shared. `from` is who was in the middle before, when
 * a partner on the map was chosen (#430): the view then offers the two's page and the
 * way back to them. Left out, it is only the map.
 */
export function talentCollabHref(lang: string, talentId: string, from?: string): string {
  const base = `${talentViewHref(lang, 'collab')}&talent=${encodeURIComponent(talentId)}`;
  return from && from !== talentId ? `${base}&from=${encodeURIComponent(from)}` : base;
}

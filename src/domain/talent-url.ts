/**
 * URL builders for the Talents section (epic #222, issue #223) — the single
 * place a talent detail path is assembled, mirroring `musicTalentPath` in
 * `music-url.ts`. Talent pages moved from `/analytics/[talentId]` to
 * `/talents/[talentId]`; building every link through this helper keeps a
 * stray hand-assembled `/analytics/${id}` from reappearing.
 *
 * Pure and framework-free, like every `src/domain` module.
 */

/** Locale-prefixed path to one talent's detail page. */
export function talentPath(lang: string, talentId: string): string {
  return `/${lang}/talents/${encodeURIComponent(talentId)}`;
}

/**
 * Locale-less variant for contexts that deliberately let the proxy negotiate
 * the locale (cookie → `Accept-Language`) via its prefix redirect.
 */
export function talentPathBare(talentId: string): string {
  return `/talents/${encodeURIComponent(talentId)}`;
}

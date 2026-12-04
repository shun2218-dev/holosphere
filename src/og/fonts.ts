/**
 * Shared Google-Font loader for the `next/og` (Satori) images — the milestone
 * card (`/api/og/milestone`) and the root share card both subset the same family
 * so the chrome never falls back to a Latin-only face on Japanese glyphs.
 *
 * Satori's built-in font is Latin-only, so any card that may render CJK (talent
 * names) needs a real CJK face. We fetch a *subsetted* Noto Sans JP — only the
 * glyphs a given card uses — and degrade gracefully to the built-in font on any
 * failure rather than erroring. Kept free of `next/og` so it stays a plain async
 * helper usable from any image route.
 */

/** The family every OG card renders in. Noto Sans JP also covers Latin glyphs. */
export const OG_FONT_FAMILY = 'Noto Sans JP';

export type OgFontWeight = 300 | 400 | 500 | 700;

export interface LoadedFont {
  name: string;
  data: ArrayBuffer;
  weight: OgFontWeight;
  style: 'normal';
}

/**
 * Fetch a single weight of {@link OG_FONT_FAMILY}, subsetted to `text`. Google's
 * CSS API returns a `truetype` URL when the request carries no modern browser
 * User-Agent (Node `fetch` sends none), which is exactly the format Satori wants.
 * Returns `null` on any failure so callers can fall back to the built-in font.
 * `family` defaults to {@link OG_FONT_FAMILY}; the site's share card asks for the
 * site's own face instead (#439).
 */
export async function loadGoogleFont(
  weight: OgFontWeight,
  text: string,
  family: string = OG_FONT_FAMILY,
): Promise<LoadedFont | null> {
  try {
    const cssUrl = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(
      family,
    )}:wght@${weight}&text=${encodeURIComponent(text)}`;
    const cssRes = await fetch(cssUrl);
    if (!cssRes.ok) return null;
    const css = await cssRes.text();
    const match = css.match(/src:\s*url\(([^)]+)\)\s*format\(['"]?(?:truetype|opentype)['"]?\)/);
    const fontUrl = match?.[1];
    if (!fontUrl) return null;
    const fontRes = await fetch(fontUrl);
    if (!fontRes.ok) return null;
    return { name: family, data: await fontRes.arrayBuffer(), weight, style: 'normal' };
  } catch {
    return null;
  }
}

/**
 * Load the regular + bold weights subsetted to `text`, dropping any that fail.
 * Returns `undefined` when none load, so it can be spread straight into
 * `ImageResponse` options (which expects `fonts` omitted, not an empty array).
 */
export async function loadOgFonts(text: string): Promise<LoadedFont[] | undefined> {
  const loaded = await Promise.all([loadGoogleFont(400, text), loadGoogleFont(700, text)]);
  const fonts = loaded.filter((font): font is LoadedFont => font !== null);
  return fonts.length > 0 ? fonts : undefined;
}

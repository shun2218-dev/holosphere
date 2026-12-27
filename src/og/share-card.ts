import { codePoints } from './font-cmap';
import type { LoadedFont } from './fonts';

/**
 * How long a share card may be cached. A CDN keeps it a day, then may serve it for up
 * to a week more while it fetches a new one; browsers always ask again.
 *
 * This suits both kinds of card. The default card's address has no version. The song
 * and milestone cards draw only what their address says, so tonight's new count is a
 * new address, not an old picture. Only a new design changes a card at the same
 * address: after a day, the next visit may still get the old card, and the one after it
 * the new one.
 */
export const SHARE_CARD_CACHE_CONTROL =
  'public, max-age=0, s-maxage=86400, stale-while-revalidate=604800';

/**
 * Five minutes, for a card with a character our font doesn't have (Hangul, an emoji).
 * `next/og` fetches a font for it, and when that fails it draws an empty box without
 * telling us, so such a card is never kept long.
 */
const FALLBACK_FONT_CACHE_CONTROL = 'public, max-age=0, s-maxage=300';

/** What each font holds, read once: `loadOgFonts` hands back the same objects. */
const coverage = new WeakMap<LoadedFont, Set<number>>();

function holds(font: LoadedFont, text: string): boolean {
  let have = coverage.get(font);
  if (!have) {
    have = codePoints(font.data);
    coverage.set(font, have);
  }
  for (const char of text) if (!have.has(char.codePointAt(0) ?? -1)) return false;
  return true;
}

function cacheControlFor(fonts: readonly LoadedFont[] | undefined, text: string): string {
  // Without our font, Japanese text may be empty boxes. The next request tries again.
  if (!fonts) return 'no-store';
  return fonts.every((font) => holds(font, text))
    ? SHARE_CARD_CACHE_CONTROL
    : FALLBACK_FONT_CACHE_CONTROL;
}

/**
 * The finished PNG of a card. `ImageResponse` draws while it is being sent, after its
 * 200 has gone out, so a card that can't be drawn would be a cacheable, broken 200.
 * Waiting for the bytes makes that a rejection, which the route turns into a 500.
 * `text` is the text from the address: the words the card adds are all in our font.
 */
export async function shareCardResponse(
  image: Response,
  { fonts, text }: { fonts: readonly LoadedFont[] | undefined; text: string },
): Promise<Response> {
  const png = await image.arrayBuffer();
  if (png.byteLength === 0) throw new Error('The card was drawn as an empty file');
  return new Response(png, {
    headers: { 'content-type': 'image/png', 'cache-control': cacheControlFor(fonts, text) },
  });
}

/** A card that couldn't be drawn. Never cached, so the next request tries again. */
export function shareCardError(): Response {
  return new Response('Failed to generate image', {
    status: 500,
    headers: { 'cache-control': 'no-store' },
  });
}

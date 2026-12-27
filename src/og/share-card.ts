/**
 * How long a share card may be cached. A CDN keeps it a day and may serve it a week
 * while it fetches a new one; browsers always ask again.
 *
 * A day suits both kinds of card. The default card's address has no version. The song
 * and milestone cards draw only what their address says, so tonight's new count is a
 * new address, not an old picture. Only a new design changes a card at the same
 * address, and it shows within a day of being asked for, not never.
 */
export const SHARE_CARD_CACHE_CONTROL =
  'public, max-age=0, s-maxage=86400, stale-while-revalidate=604800';

/**
 * The finished PNG of a card. `ImageResponse` draws while it is being sent, after its
 * 200 has gone out, so a card that can't be drawn would be a cacheable, broken 200.
 * Waiting for the bytes makes that a rejection, which the route turns into a 500.
 */
export async function shareCardResponse(image: Response): Promise<Response> {
  return new Response(await image.arrayBuffer(), {
    headers: { 'content-type': 'image/png', 'cache-control': SHARE_CARD_CACHE_CONTROL },
  });
}

/** A card that couldn't be drawn. Never cached, so the next request tries again. */
export function shareCardError(): Response {
  return new Response('Failed to generate image', {
    status: 500,
    headers: { 'cache-control': 'no-store' },
  });
}

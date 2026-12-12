/**
 * For stories: shows a link's ring as if its page were loading. `useLinkStatus` is
 * only pending in a real navigation, so a story sets the attribute it would set.
 * React leaves it alone, because the ring renders none while not pending.
 */
export function showLinkPending(link: HTMLElement) {
  const ring = link.querySelector<HTMLElement>('[data-link-pending-ring]');
  if (!ring) throw new Error('No LinkPendingRing in this link');
  ring.setAttribute('data-pending', '');
}

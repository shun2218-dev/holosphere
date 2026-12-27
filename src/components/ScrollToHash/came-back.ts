/**
 * Whether the page now shown was reached by back or forward. The layout loads this with
 * every page (`NavProgress`): after a reload somewhere else, back to a page with a hash
 * comes before that page's own code is there to hear it (#584).
 */
let wentBackTo = '';
if (typeof window !== 'undefined') {
  window.addEventListener('popstate', () => {
    wentBackTo = window.location.href;
  });
}

/** Only true once `popstate` has come, which in Chromium can be after the page shows. */
export const cameBack = () => wentBackTo === window.location.href;

/** The reader is leaving a page: if not by back or forward, the last one is history. */
export function forgetOldTraversal() {
  if (!cameBack()) wentBackTo = '';
}

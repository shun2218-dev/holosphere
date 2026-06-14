import { ROOT_OG_ALT, ROOT_OG_CONTENT_TYPE, ROOT_OG_SIZE, renderRootOgImage } from '@/og/root-card';

/**
 * Root Twitter (`summary_large_image`) card (`/twitter-image`). The same branded
 * card the OG image uses, so X unfurls the site identically.
 */
export const alt = ROOT_OG_ALT;
export const size = ROOT_OG_SIZE;
export const contentType = ROOT_OG_CONTENT_TYPE;

export default function Image() {
  return renderRootOgImage();
}

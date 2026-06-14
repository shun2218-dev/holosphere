import { ROOT_OG_ALT, ROOT_OG_CONTENT_TYPE, ROOT_OG_SIZE, renderRootOgImage } from '@/og/root-card';

/**
 * Root Open Graph image (`/opengraph-image`). The file-convention default share
 * card for the whole site — child routes inherit it unless they set their own
 * (the talent pages do, via their per-milestone `openGraph.images`).
 */
export const alt = ROOT_OG_ALT;
export const size = ROOT_OG_SIZE;
export const contentType = ROOT_OG_CONTENT_TYPE;

export default function Image() {
  return renderRootOgImage();
}

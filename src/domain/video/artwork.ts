/**
 * Where a video's artwork lives on YouTube's image host, derived from the video
 * id alone (zero API quota). Pages load these URLs directly: they are already
 * small WebP files on a CDN, so running them through the image optimizer would
 * only spend its monthly quota.
 *
 * Only `hqdefault` and `mqdefault` are guaranteed to exist, so each size is an
 * ordered list and the component moves down it.
 */

export type ArtworkSize = 'lg' | 'md';

export interface ArtworkSource {
  url: string;
  /**
   * The file is 4:3 with black bars above and below the 16:9 picture. A tall
   * crop has to zoom past those bars.
   */
  barred: boolean;
}

const webp = (id: string, name: string) => `https://i.ytimg.com/vi_webp/${id}/${name}.webp`;
const jpg = (id: string, name: string) => `https://i.ytimg.com/vi/${id}/${name}.jpg`;

/** Best source first. `lg` is for pictures wider than about 200px in a tall crop. */
export function artworkSources(videoId: string, size: ArtworkSize): ArtworkSource[] {
  if (videoId === '') return [];
  const common = [
    { url: webp(videoId, 'sddefault'), barred: true },
    { url: jpg(videoId, 'hqdefault'), barred: true },
  ];
  return size === 'lg'
    ? [{ url: webp(videoId, 'maxresdefault'), barred: false }, ...common]
    : common;
}

/** A small 16:9 file for the blurred page background. */
export function backdropUrl(videoId: string): string {
  return jpg(videoId, 'mqdefault');
}

/**
 * YouTube answers a missing size with a 404 whose body is a 120px grey picture.
 * Browsers draw it and report success, so the width is the only signal.
 */
export function isMissingArtwork(naturalWidth: number): boolean {
  return naturalWidth <= 120;
}

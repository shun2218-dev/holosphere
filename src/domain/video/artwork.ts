/**
 * Where a video's artwork lives on YouTube's image host, derived from the video
 * id alone (zero API quota). Pages load these URLs directly: they are already
 * small WebP files on a CDN, so running them through the image optimizer would
 * only spend its monthly quota.
 *
 * Only `hqdefault` and `mqdefault` are guaranteed to exist, so each size is an
 * ordered list and the component moves down it.
 */

export type ArtworkSize = 'lg' | 'md' | 'sm' | 'xs';

export interface ArtworkSource {
  url: string;
  /**
   * The file is 4:3 with black bars above and below its 16:9 picture. Crops must
   * leave the bars out.
   */
  barred: boolean;
}

const webp = (id: string, name: string) => `https://i.ytimg.com/vi_webp/${id}/${name}.webp`;
const jpg = (id: string, name: string) => `https://i.ytimg.com/vi/${id}/${name}.jpg`;

/**
 * Best source first. `lg` is for pictures wider than about 200px in a tall crop.
 * `sm` is for whole pictures that are about 150px wide on phones, and `xs` for those that
 * are never wider than that: the same files, the smallest first.
 */
export function artworkSources(videoId: string, size: ArtworkSize): ArtworkSource[] {
  if (videoId === '') return [];
  const common = [
    { url: webp(videoId, 'sddefault'), barred: true },
    { url: jpg(videoId, 'hqdefault'), barred: true },
  ];
  if (size === 'lg') return [{ url: webp(videoId, 'maxresdefault'), barred: false }, ...common];
  if (size === 'xs') return artworkSources(videoId, 'sm').toReversed();
  if (size === 'sm') return [...common, { url: jpg(videoId, 'mqdefault'), barred: false }];
  return common;
}

/**
 * The same files for a small box on a phone, smaller ones first. Both lists have the
 * same files, so they run out together whatever the screen's width.
 */
export function phoneArtworkSources(videoId: string, size: 'lg' | 'sm' = 'lg'): ArtworkSource[] {
  if (size === 'sm') return artworkSources(videoId, 'sm').toReversed();
  const [largest, ...smaller] = artworkSources(videoId, 'lg');
  return largest ? [...smaller, largest] : [];
}

/** The size of `maxresdefault`. Crops are measured in its pixels. */
export const ARTWORK_WIDTH = 1280;
export const ARTWORK_HEIGHT = 720;

/** A 3:4 part of a picture, and the square inside it with the same `x` and `width`. */
export interface ArtworkCrop {
  x: number;
  y: number;
  /** The height is 4/3 of it. */
  width: number;
  /** The top of the square. */
  squareY: number;
}

const percent = (part: number, whole: number) => `${(100 * part) / whole}%`;

/**
 * Where to put the whole 16:9 picture so that its crop fills the box. `width` is a
 * share of the box. The rest are shares of the picture, for `translate`, so they
 * don't depend on the shape of the box.
 */
export function cropFrame(crop: ArtworkCrop) {
  return {
    width: percent(ARTWORK_WIDTH, crop.width),
    x: percent(-crop.x, ARTWORK_WIDTH),
    y: percent(-crop.y, ARTWORK_HEIGHT),
    squareY: percent(-crop.squareY, ARTWORK_HEIGHT),
  };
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

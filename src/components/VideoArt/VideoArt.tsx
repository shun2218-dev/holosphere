'use client';

import Image from 'next/image';
import { type CSSProperties, type ReactNode, useEffect, useRef, useState } from 'react';

import { MusicThumbnailFallback } from '@/components/MusicThumbnail/MusicThumbnail';
import {
  type ArtworkCrop,
  type ArtworkSize,
  type ArtworkSource,
  artworkSources,
  cropFrame,
  isMissingArtwork,
  phoneArtworkSources,
} from '@/domain/video/artwork';
import { cn } from '@/utils/cn';

export interface VideoArtProps {
  videoId: string;
  /**
   * `tall` is a 9:16 crop of the middle. On a Short that is exactly the vertical
   * picture, without the dark sides. `wide` is the whole 16:9 picture. `fill`
   * takes the parent's box and crops like `tall`. `portrait` is a square on phones
   * and 3:4 from `sm`. `bleed` is `wide` with square corners, to reach the edges of
   * the page. `upright` is 3:4 at every width, for small pictures in a list on phones.
   * Below `sm`, a smaller file loads for `bleed` and a cropped `portrait` or `upright`
   * at `size="lg"`, and for `wide` at `size="sm"`.
   */
  shape: 'tall' | 'wide' | 'bleed' | 'fill' | 'portrait' | 'upright';
  /**
   * The part that `portrait` shows: its square on phones, all of it from `sm`.
   * `upright` always shows all of it.
   */
  crop?: ArtworkCrop;
  /** `lg` for pictures wider than about 200px, `sm` for `wide` ones that are small on phones. */
  size?: ArtworkSize;
  /** Decorative by default: the enclosing link names the video. */
  alt?: string;
  /** Load straight away: only for pictures visible on the first screen. */
  eager?: boolean;
  /** Tints the music-note placeholder when no picture can be loaded. */
  accentColor?: string;
  /** Shown instead of that placeholder. */
  fallback?: ReactNode;
  className?: string;
}

/**
 * A video's artwork. Falls back through smaller files, then to a placeholder.
 * A client component because only the browser can tell a picture is missing.
 */
export function VideoArt({
  videoId,
  shape,
  crop,
  size = 'md',
  alt = '',
  eager = false,
  accentColor,
  fallback,
  className,
}: VideoArtProps) {
  const smallWide = size === 'sm' && shape === 'wide';
  return (
    <span
      data-testid={`video-art-${videoId}`}
      className={cn(
        'block overflow-hidden bg-surface',
        shape === 'fill' && 'absolute inset-0',
        shape === 'portrait' && 'relative aspect-square sm:aspect-[3/4]',
        shape === 'upright' && 'relative aspect-[3/4]',
        (shape === 'tall' || shape === 'wide') && 'relative rounded-lg',
        shape === 'tall' && 'aspect-[9/16]',
        shape === 'wide' && 'aspect-video',
        shape === 'bleed' && 'relative aspect-video',
        className,
      )}
    >
      {/* Keyed, so another video or size starts again from its best file. */}
      <Picture
        key={`${videoId}:${size}`}
        sources={artworkSources(videoId, size)}
        phoneSources={
          size === 'lg' &&
          (shape === 'bleed' || ((shape === 'portrait' || shape === 'upright') && crop))
            ? phoneArtworkSources(videoId)
            : smallWide
              ? phoneArtworkSources(videoId, 'sm')
              : undefined
        }
        whole={shape === 'bleed' || smallWide}
        alt={alt}
        eager={eager}
        crop={crop}
        squareOnPhone={shape === 'portrait'}
        fallback={fallback ?? <MusicThumbnailFallback accentColor={accentColor} />}
      />
    </span>
  );
}

/**
 * Wraps the image. A 4:3 file gets a frame 4/3 as tall as the box, so
 * `object-cover` crops to its 16:9 picture and the bars fall outside.
 */
const FRAME = 'absolute inset-x-0 block';
const FULL = 'inset-y-0';
const PAST_THE_BARS = '-top-[16.67%] h-[133.34%]';

/**
 * A crop's frame is the whole 16:9 picture. `object-cover` takes the bars off a
 * 4:3 file in it, so every file lines up the same way.
 */
const CROPPED =
  'absolute top-0 left-0 block aspect-video [transform:translate(var(--x),var(--square-y))] sm:[transform:translate(var(--x),var(--y))]';

/** The same, for a box that is 3:4 at every width. */
const CROPPED_UPRIGHT =
  'absolute top-0 left-0 block aspect-video [transform:translate(var(--x),var(--y))]';

function cropStyle(crop: ArtworkCrop): CSSProperties {
  const { width, x, y, squareY } = cropFrame(crop);
  return { width, '--x': x, '--y': y, '--square-y': squareY } as CSSProperties;
}

/** Exactly Tailwind's `sm`, where `portrait` changes shape. */
const FROM_SM = '(min-width: 40rem)';

function Picture({
  sources,
  phoneSources = sources,
  alt,
  eager,
  crop,
  squareOnPhone,
  whole,
  fallback,
}: {
  sources: readonly ArtworkSource[];
  /** Used below `sm`: the same files in another order. */
  phoneSources?: readonly ArtworkSource[];
  alt: string;
  eager: boolean;
  crop?: ArtworkCrop;
  /** The box is square below `sm`, so the crop uses its square there. */
  squareOnPhone: boolean;
  /** The box is 16:9, so `object-cover` alone takes the bars off either file. */
  whole: boolean;
  fallback: ReactNode;
}) {
  // Kept by URL, not position: a file that failed at one width isn't tried at another.
  const [failed, setFailed] = useState<readonly string[]>([]);
  const works = ({ url }: ArtworkSource) => !failed.includes(url);
  const source = sources.find(works);
  const phoneSource = phoneSources.find(works);
  const responsive = source?.url !== phoneSource?.url;

  // The browser chooses the file. But when the screen's width makes it switch,
  // Chromium reports no error if the new file fails, and `next/image` reports only
  // one load for each `src`. A new element reports both. Next hides this page, and
  // stops its effects, while another is open. So the last width is remembered, and
  // compared again when they restart.
  const [switches, setSwitches] = useState(0);
  const wasWide = useRef<boolean | null>(null);
  useEffect(() => {
    if (!responsive) return;
    const query = window.matchMedia(FROM_SM);
    const check = () => {
      if (wasWide.current !== null && wasWide.current !== query.matches) {
        setSwitches((count) => count + 1);
      }
      wasWide.current = query.matches;
    };
    check();
    query.addEventListener('change', check);
    return () => query.removeEventListener('change', check);
  }, [responsive]);

  if (!source || !phoneSource) return fallback;

  const fail = (url: string) => setFailed((urls) => (urls.includes(url) ? urls : [...urls, url]));
  // With a `<source>`, only the browser knows which file it chose.
  const fileOf = (img: HTMLImageElement) => (responsive && img.currentSrc) || phoneSource.url;

  const image = (
    <Image
      key={phoneSource.url}
      src={phoneSource.url}
      alt={alt}
      fill
      unoptimized
      loading={eager ? 'eager' : 'lazy'}
      className="object-cover"
      onLoad={(event) => {
        const img = event.currentTarget;
        if (isMissingArtwork(img.naturalWidth)) fail(fileOf(img));
      }}
      onError={(event) => fail(fileOf(event.currentTarget))}
    />
  );

  return (
    <span
      className={
        crop
          ? squareOnPhone
            ? CROPPED
            : CROPPED_UPRIGHT
          : cn(FRAME, source.barred && !whole ? PAST_THE_BARS : FULL)
      }
      style={crop && cropStyle(crop)}
    >
      {responsive ? (
        <picture key={`${phoneSource.url} ${source.url} ${switches}`}>
          <source media={FROM_SM} srcSet={source.url} />
          {image}
        </picture>
      ) : (
        image
      )}
    </span>
  );
}

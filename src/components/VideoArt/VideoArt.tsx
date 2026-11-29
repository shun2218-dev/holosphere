'use client';

import Image from 'next/image';
import { useState } from 'react';

import { MusicThumbnailFallback } from '@/components/MusicThumbnail/MusicThumbnail';
import {
  type ArtworkSize,
  type ArtworkSource,
  artworkSources,
  isMissingArtwork,
} from '@/domain/video/artwork';
import { cn } from '@/utils/cn';

export interface VideoArtProps {
  videoId: string;
  /**
   * `tall` is a 9:16 crop of the middle. On a Short that is exactly the vertical
   * picture, without the dark sides. `wide` is the whole 16:9 picture. `fill`
   * takes the parent's box and crops like `tall`.
   */
  shape: 'tall' | 'wide' | 'fill';
  /** `lg` for pictures wider than about 200px. */
  size?: ArtworkSize;
  /** Decorative by default: the enclosing link names the video. */
  alt?: string;
  /** Load straight away: only for pictures visible on the first screen. */
  eager?: boolean;
  /** Tints the placeholder when no picture can be loaded. */
  accentColor?: string;
  className?: string;
}

/**
 * A video's artwork. Falls back through smaller files, then to a placeholder.
 * A client component because only the browser can tell a picture is missing.
 */
export function VideoArt({
  videoId,
  shape,
  size = 'md',
  alt = '',
  eager = false,
  accentColor,
  className,
}: VideoArtProps) {
  return (
    <span
      data-testid={`video-art-${videoId}`}
      className={cn(
        'block overflow-hidden bg-surface',
        shape === 'fill' ? 'absolute inset-0' : 'relative rounded-lg',
        shape === 'tall' && 'aspect-[9/16]',
        shape === 'wide' && 'aspect-video',
        className,
      )}
    >
      {/* Keyed, so another video or size starts again from its best file. */}
      <Picture
        key={`${videoId}:${size}`}
        sources={artworkSources(videoId, size)}
        alt={alt}
        eager={eager}
        accentColor={accentColor}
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

function Picture({
  sources,
  alt,
  eager,
  accentColor,
}: {
  sources: readonly ArtworkSource[];
  alt: string;
  eager: boolean;
  accentColor?: string;
}) {
  const [index, setIndex] = useState(0);
  const source = sources[index];
  if (!source) return <MusicThumbnailFallback accentColor={accentColor} />;

  const next = () => setIndex(index + 1);
  return (
    <span className={cn(FRAME, source.barred ? PAST_THE_BARS : FULL)}>
      <Image
        key={source.url}
        src={source.url}
        alt={alt}
        fill
        unoptimized
        loading={eager ? 'eager' : 'lazy'}
        className="object-cover"
        onLoad={(event) => {
          if (isMissingArtwork(event.currentTarget.naturalWidth)) next();
        }}
        onError={next}
      />
    </span>
  );
}

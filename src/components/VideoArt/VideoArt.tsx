'use client';

import Image from 'next/image';
import { useState } from 'react';

import { MusicThumbnailFallback } from '@/components/MusicThumbnail/MusicThumbnail';
import { type ArtworkSize, artworkSources, isMissingArtwork } from '@/domain/video/artwork';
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
  const sources = artworkSources(videoId, size);
  // Keyed by video, so a reused tile starts again from the best file.
  const [missed, setMissed] = useState({ videoId, count: 0 });
  const index = missed.videoId === videoId ? missed.count : 0;
  const source = sources[index];
  const next = () => setMissed({ videoId, count: index + 1 });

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
      {source ? (
        <Image
          key={source.url}
          src={source.url}
          alt={alt}
          fill
          unoptimized
          loading={eager ? 'eager' : 'lazy'}
          className={cn('object-cover', shape !== 'wide' && source.barred && 'scale-[1.334]')}
          onLoad={(event) => {
            if (isMissingArtwork(event.currentTarget.naturalWidth)) next();
          }}
          onError={next}
        />
      ) : (
        <MusicThumbnailFallback accentColor={accentColor} />
      )}
    </span>
  );
}

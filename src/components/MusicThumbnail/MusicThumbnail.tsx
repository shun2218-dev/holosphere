'use client';

import Image from 'next/image';
import { useState } from 'react';

import { Icon } from '@/components/ui/Icon';
import { cn } from '@/utils/cn';

/**
 * YouTube video thumbnail for the music pages (epic #153, issue #155) — the
 * **only** client component in the catalog, and only because `onError` needs a
 * browser event handler: when YouTube serves no image (deleted/private video),
 * the broken bitmap is swapped for a brand-gradient music-note placeholder instead.
 *
 * Layout rules:
 *   - The wrapper is `aspect-video`, reserving the 16:9 box **before** the
 *     image loads — zero CLS. `hqdefault.jpg` is 4:3 with letterbox bars, so
 *     the `fill` + `object-cover` crop removes the bars inside the fixed box.
 *   - `alt` defaults to `''`: the card's enclosing link carries the accessible
 *     name (the title), so the image is decorative — a non-empty alt would make
 *     screen readers announce the title twice.
 *   - `priority` marks above-the-fold thumbnails (the first grid row); it maps
 *     to `next/image`'s Next-16 `preload` prop (`priority` itself is deprecated
 *     in 16) plus eager loading.
 */
export interface MusicThumbnailProps {
  /** YouTube video id — the thumbnail is derived, zero API quota. */
  videoId: string;
  /** Decorative by default; pass text only when no adjacent element names the video. */
  alt?: string;
  /** Any CSS colour, tinting the fallback gradient. Defaults to the page's accent. */
  accentColor?: string;
  /** Preload + eager-load: set for first-view thumbnails only. */
  priority?: boolean;
  className?: string;
}

/** The site accent, or the talent's on their page. */
const DEFAULT_ACCENT = 'var(--hs-accent)';

/**
 * The zero-image placeholder: brand/talent gradient + a music-note icon. Exported separately so
 * Storybook can exercise the fallback deterministically (no network failure
 * required) — the client wrapper swaps to it via `onError`.
 */
export function MusicThumbnailFallback({ accentColor = DEFAULT_ACCENT }: { accentColor?: string }) {
  return (
    <span
      data-testid="music-thumbnail-fallback"
      aria-hidden="true"
      className="absolute inset-0 flex items-center justify-center"
      style={{
        background: `linear-gradient(135deg, color-mix(in srgb, ${accentColor} 25%, transparent) 0%, var(--hs-page) 80%)`,
      }}
    >
      <Icon name="music-note" size="xl" className="text-muted" />
    </span>
  );
}

export function MusicThumbnail({
  videoId,
  alt = '',
  accentColor = DEFAULT_ACCENT,
  priority = false,
  className,
}: MusicThumbnailProps) {
  const [failed, setFailed] = useState(false);
  const showFallback = failed || videoId === '';

  return (
    <span
      className={cn('relative block aspect-video w-full overflow-hidden bg-white/5', className)}
      data-testid={`music-thumbnail-${videoId}`}
    >
      {showFallback ? (
        <MusicThumbnailFallback accentColor={accentColor} />
      ) : (
        <Image
          src={`https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`}
          alt={alt}
          fill
          sizes="(min-width: 1280px) 25vw, (min-width: 768px) 33vw, 50vw"
          className="object-cover"
          preload={priority}
          onError={() => setFailed(true)}
        />
      )}
    </span>
  );
}

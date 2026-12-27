import Image from 'next/image';

import { backdropUrl } from '@/domain/video/artwork';
import { cn } from '@/utils/cn';

export interface BackdropArt {
  videoId: string;
  /** A Short: zoom past the dark sides of its thumbnail. */
  vertical: boolean;
}

export interface BackdropProps {
  /** Artwork to blend; only `active` is visible. */
  art: readonly BackdropArt[];
  active?: number;
  /**
   * `site` pulls the artwork towards the site's blue. `faint` leaves its colours
   * alone and shows much less of it, for a page in a talent's own colours.
   */
  tone?: 'site' | 'faint';
}

/**
 * The blurred artwork behind a page, running up behind the nav. It is placed
 * against `<body>`, so don't render it inside a positioned ancestor.
 *
 * Readable on any picture: 55% brightness and 42% opacity over the navy keep even
 * a pure white picture dark enough for white, muted and accent text. The blue tint
 * is part of that calculation, and `faint` is checked against every talent's
 * colours (both pinned in `Backdrop.test.tsx`).
 *
 * Decoration, so without a picture it shows nothing (#529).
 */
export function Backdrop({ art, active = 0, tone = 'site' }: BackdropProps) {
  if (art.length === 0) return null;
  return (
    <div
      aria-hidden="true"
      data-testid="backdrop"
      className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[1400px] max-h-full overflow-hidden [mask-image:linear-gradient(black_55%,transparent)]"
    >
      {art.map((item, index) => (
        <div
          // `active` is a position, and two entries can be the same video: a
          // medley tagged with two songs can open both on the home page (#374).
          // biome-ignore lint/suspicious/noArrayIndexKey: the list is positional.
          key={index}
          className={cn(
            'absolute inset-0 isolate transition-opacity duration-[600ms] ease-linear motion-reduce:transition-none',
            index !== active && 'opacity-0',
            index === active && (tone === 'site' ? 'opacity-[0.42]' : 'opacity-[0.1]'),
          )}
        >
          <Image
            src={backdropUrl(item.videoId)}
            alt=""
            fill
            unoptimized
            className={cn(
              'object-cover [filter:blur(48px)_saturate(1.5)_brightness(0.55)]',
              item.vertical ? 'scale-[2.4]' : 'scale-110',
            )}
          />
          {tone === 'site' ? (
            <>
              {/* Pulls grey or brown pictures towards the site's blue. The `color`
              blend keeps their luma, so it barely changes the contrast. */}
              <div className="absolute inset-0 bg-[#1f55d6] opacity-75 mix-blend-color" />
            </>
          ) : null}
        </div>
      ))}
    </div>
  );
}

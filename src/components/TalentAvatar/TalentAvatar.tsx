import { VideoArt } from '@/components/VideoArt/VideoArt';
import type { ArtworkCrop } from '@/domain/video/artwork';
import { cn } from '@/utils/cn';

const SIZES = {
  /** A row in a list: a 32px circle. */
  sm: 'size-8 rounded-full',
  /** Beside a name: a 48px circle. */
  md: 'size-12 rounded-full',
  /** Someone being celebrated: an 88px circle on phones, 112px from `md`. */
  lg: 'size-[88px] rounded-full md:size-28',
  /** A circle as wide as its box, which sets the size: the collab map's varied sizes. */
  fill: 'size-full rounded-full',
  /** A 64px square, for a row of someone's lives. */
  square: 'size-16',
  /** A small square, for a live in the calendar: 48px on phones, 40px from `sm`. */
  squareSm: 'size-12 sm:size-10',
  /** A square as wide as its box. */
  squareFill: 'w-full aspect-square',
  /** A 48 × 64 picture, for a row on a phone. */
  row: 'w-12 aspect-[3/4] rounded',
  /** A 3:4 picture as wide as its column, for a tile. */
  tile: 'w-full aspect-[3/4]',
  /** The same, for a wall of small ones: it loads a smaller file. */
  wall: 'w-full aspect-[3/4]',
} as const;

export interface TalentAvatarProps {
  /** From `src/data/talent-pictures.ts`, the same picture as on `/talents`. */
  picture?: { videoId: string; crop: ArtworkCrop };
  /** Their colour (hex): fills the shape when there is no picture. */
  color: string;
  size?: keyof typeof SIZES;
}

/**
 * A talent's picture. The circles show the square part of their `/talents` picture,
 * and the 3:4 sizes all of it, so the face is where someone has checked it is.
 * Decorative: the name is always next to it.
 */
export function TalentAvatar({ picture, color, size = 'md' }: TalentAvatarProps) {
  const isPortrait = size === 'row' || size === 'tile' || size === 'wall';
  const panel = (
    <span
      data-testid="talent-avatar-colour"
      className="absolute inset-0"
      style={{ backgroundColor: color }}
    />
  );
  return (
    <span
      aria-hidden="true"
      data-testid="talent-avatar"
      className={cn('relative block shrink-0 overflow-hidden', SIZES[size])}
    >
      {picture ? (
        <VideoArt
          videoId={picture.videoId}
          shape="fill"
          // `fill` crops to the square below `sm` and to 3:4 from it. A circle is the
          // square at every width, and the portrait sizes are 3:4 at every width.
          crop={
            isPortrait
              ? { ...picture.crop, squareY: picture.crop.y }
              : { ...picture.crop, y: picture.crop.squareY }
          }
          size={size === 'tile' ? 'lg' : 'md'}
          fallback={panel}
        />
      ) : (
        panel
      )}
    </span>
  );
}

import { VideoArt } from '@/components/VideoArt/VideoArt';
import type { ArtworkCrop } from '@/domain/video/artwork';
import { cn } from '@/utils/cn';

const SIZES = {
  /** A row in a list: 32px. */
  sm: 'size-8',
  /** Beside a name: 48px. */
  md: 'size-12',
} as const;

export interface TalentAvatarProps {
  /** From `src/data/talent-pictures.ts`, the same picture as on `/talents`. */
  picture?: { videoId: string; crop: ArtworkCrop };
  /** Their colour (hex): fills the circle when there is no picture. */
  color: string;
  size?: keyof typeof SIZES;
}

/**
 * A talent's picture in a circle. It is the square part of their `/talents` picture,
 * so the face is where someone has checked it is. Decorative: the name is always
 * next to it.
 */
export function TalentAvatar({ picture, color, size = 'md' }: TalentAvatarProps) {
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
      className={cn('relative block shrink-0 overflow-hidden rounded-full', SIZES[size])}
    >
      {picture ? (
        <VideoArt
          videoId={picture.videoId}
          shape="fill"
          // The square at every width: a circle has no 3:4 version.
          crop={{ ...picture.crop, y: picture.crop.squareY }}
          size="md"
          fallback={panel}
        />
      ) : (
        panel
      )}
    </span>
  );
}

import { VideoArt } from '@/components/VideoArt/VideoArt';
import { cn } from '@/utils/cn';

export interface SongWallProps {
  /** From `buildSongWall`. */
  columns: readonly (readonly { videoId: string; vertical: boolean }[])[];
}

/** Staggered, so the columns read as one wall. Only with a full set of columns. */
const OFFSETS = ['lg:-mt-[60px]', '', 'lg:-mt-[30px]'];

/**
 * A song's pictures beside its title. Decorative: every video is also in the
 * list below, with its name. Pointing at a picture dims the others. Being decoration, it
 * shows nothing without pictures (#529).
 */
export function SongWall({ columns }: SongWallProps) {
  if (columns.length === 0) return null;
  const isWall = columns.some((column) => column.length > 1);
  const single = !isWall && columns.length === 1 ? columns[0][0] : null;

  return (
    <div
      aria-hidden="true"
      data-testid="song-wall"
      className={cn(
        'group/wall flex w-full gap-1.5 overflow-hidden lg:gap-3',
        isWall && 'max-h-[430px] lg:max-h-[760px]',
        single?.vertical && 'max-w-[300px] lg:max-w-[400px]',
        !isWall && columns.length === 2 && 'max-w-[560px]',
      )}
    >
      {columns.map((column, index) => (
        <div
          key={column[0]?.videoId ?? index}
          className={cn('flex min-w-0 flex-1 flex-col gap-1.5 lg:gap-3', isWall && OFFSETS[index])}
        >
          {column.map((art, row) => (
            <VideoArt
              key={art.videoId}
              videoId={art.videoId}
              shape={art.vertical ? 'tall' : 'wide'}
              size="lg"
              // Lower rows may be cut off, so the browser decides about those.
              eager={row < 2}
              className="shrink-0 transition-opacity duration-200 hover:!opacity-100 group-hover/wall:opacity-45 motion-reduce:transition-none"
            />
          ))}
        </div>
      ))}
    </div>
  );
}

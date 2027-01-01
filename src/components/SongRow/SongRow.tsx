import Link from 'next/link';

import { VideoArt } from '@/components/VideoArt/VideoArt';
import { VideoArtPlaceholder } from '@/components/VideoArt/VideoArtPlaceholder';
import type { SongArt } from '@/domain/song/song-hero';
import type { SongRef } from '@/domain/view/refs';

export interface SongRowProps {
  /** The song being shown — see `src/domain/view/refs.ts`. */
  song: SongRef;
  /** The picture at the top of the song's page (`pickSongHero`). */
  art: SongArt | null;
  /** How widely it was sung: 「動画53本、33人」 (`songReach`). */
  reach?: string;
  /** Who posted it first. Never cut, so 「ほか30人」 always shows; it breaks between names. */
  detail?: string;
  /** Views gained, already formatted, at the right end: 「+64万回」. */
  gain?: string;
}

/**
 * One song as a row: a small picture, its name and what is known of it (#652). Put it in an
 * `<li>` with a line above it. The whole row is the link to the song's page.
 *
 * It shows no position and no rank: the list's order says enough, and it orders songs, never
 * people.
 */
export function SongRow({ song, art, reach, detail, gain }: SongRowProps) {
  const body = (
    <>
      <span aria-hidden="true" className="w-24 shrink-0 md:w-28" data-testid="song-row-art">
        <RowArt art={art} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 leading-[1.45] decoration-1 underline-offset-4 [overflow-wrap:anywhere] group-hover:underline md:text-[17px]">
          {song.displayName}
        </span>
        {reach ? (
          <span className="block text-muted text-sm leading-[1.6] tabular-nums">{reach}</span>
        ) : null}
        {detail ? (
          <span className="block break-keep text-muted text-sm leading-[1.6] [overflow-wrap:anywhere]">
            {detail}
          </span>
        ) : null}
      </span>
      {gain ? <span className="shrink-0 text-accent tabular-nums">{gain}</span> : null}
    </>
  );
  const shell = 'flex items-center gap-4 py-3';
  if (!song.href) {
    return (
      <div className={shell} data-testid={`song-row-${song.key}`}>
        {body}
      </div>
    );
  }
  return (
    <Link
      href={song.href}
      className={`group ${shell} focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus`}
      data-testid={`song-row-${song.key}`}
    >
      {body}
    </Link>
  );
}

function RowArt({ art }: { art: SongArt | null }) {
  if (!art?.vertical) return <VideoArt videoId={art?.videoId ?? ''} shape="wide" size="xs" />;
  // A Short's file is 16:9 too, with its vertical picture in the middle third and dark sides.
  // Zoomed until that third is as wide as the row's box, from a little below its top, where
  // the face usually is.
  return (
    <span className="relative block aspect-video overflow-hidden rounded-lg bg-surface">
      <span className="absolute top-[-69%] left-[-108%] block w-[316%]">
        <VideoArt
          videoId={art.videoId}
          shape="wide"
          fallback={
            // Only the part that the row's box shows, so the note isn't zoomed out of it.
            <span className="absolute top-[21.8%] left-[34.2%] block h-[31.7%] w-[31.7%]">
              <VideoArtPlaceholder />
            </span>
          }
        />
      </span>
    </span>
  );
}

import Link from 'next/link';

import { VideoArt } from '@/components/VideoArt/VideoArt';
import { cn } from '@/utils/cn';
import { displayTitleClass } from '@/utils/display-title';

export interface SongMatchData {
  title: string;
  href: string;
  /** Localized counts, e.g. "24人が参加した動画30本". Includes hidden videos. */
  summary: string;
  /**
   * Who posted it and when: the first post, "最初は天音かなた、2023年5月15日", or the original
   * in the picture when that came later, "オリジナル曲は…".
   */
  post: string | null;
  /** From `heroArtOf`: the picture at the top of the song's page. */
  art: { videoId: string; vertical: boolean } | null;
}

export interface SongMatchProps {
  song: SongMatchData;
  /** Other matching songs. */
  others?: readonly { title: string; href: string }[];
  /** Heading for `others`. */
  othersLabel: string;
}

/** The song a search is about, above the video results. One link to its page. */
export function SongMatch({ song, others = [], othersLabel }: SongMatchProps) {
  return (
    <div data-testid="song-match">
      <Link
        href={song.href}
        aria-labelledby="song-match-title"
        aria-describedby="song-match-facts"
        data-testid="song-match-link"
        className="group flex flex-col gap-5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-4 md:flex-row md:items-center md:gap-10"
      >
        <div className="min-w-0 flex-1">
          <h2
            id="song-match-title"
            className={cn(
              'font-light text-accent [overflow-wrap:anywhere]',
              displayTitleClass(song.title),
            )}
          >
            {song.title}
          </h2>
          <div id="song-match-facts" className="mt-3">
            <p className="text-[17px] tabular-nums group-hover:underline">{song.summary}</p>
            {song.post ? <p className="text-muted">{song.post}</p> : null}
          </div>
        </div>
        {song.art ? (
          <span
            className={cn(
              'block shrink-0',
              // A Short is about as tall as the others are on a PC.
              song.art.vertical ? 'w-[200px] md:w-[180px]' : 'w-full md:w-[46%]',
            )}
          >
            <VideoArt
              videoId={song.art.videoId}
              shape={song.art.vertical ? 'tall' : 'wide'}
              size="lg"
              eager
            />
          </span>
        ) : null}
      </Link>
      {others.length > 0 ? (
        <div className="mt-5 flex flex-wrap items-center gap-x-6">
          <h2 className="text-[13px] text-muted">{othersLabel}</h2>
          <ul className="flex flex-wrap gap-x-6" data-testid="song-match-others">
            {others.map((other) => (
              <li key={other.href}>
                <Link
                  href={other.href}
                  className="flex min-h-11 items-center hover:text-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus"
                >
                  {other.title}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

import Link from 'next/link';

import { VideoArt } from '@/components/VideoArt/VideoArt';
import { cn } from '@/utils/cn';
import { displayTitleClass } from '@/utils/display-title';

export interface SongMatchData {
  title: string;
  href: string;
  /** Localized counts, e.g. "24人が参加した動画30本". Includes hidden videos. */
  summary: string;
  /** Localized first post, e.g. "最初は天音かなた、2023年5月15日". */
  first: string | null;
  art: readonly { videoId: string; vertical: boolean }[];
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
            {song.first ? <p className="text-muted">{song.first}</p> : null}
          </div>
        </div>
        {song.art.length > 0 ? (
          <span className="flex h-[124px] shrink-0 overflow-hidden rounded-lg md:h-64 md:max-w-[60%]">
            {song.art.map((art) => (
              <span
                key={art.videoId}
                className={cn(
                  'relative h-full min-w-0',
                  art.vertical ? 'aspect-[9/16]' : 'aspect-video',
                )}
              >
                <VideoArt videoId={art.videoId} shape="fill" eager />
              </span>
            ))}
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

'use client';

import Link from 'next/link';
import { useState } from 'react';

import { Backdrop } from '@/components/Backdrop/Backdrop';
import { VideoArt } from '@/components/VideoArt/VideoArt';
import { cn } from '@/utils/cn';

export interface SongStageItem {
  songKey: string;
  title: string;
  href: string;
  /** Localized counts, e.g. "52本、33人". */
  meta: string;
  art: readonly { videoId: string; vertical: boolean }[];
}

export interface SongStageProps {
  songs: readonly SongStageItem[];
  /** Accessible name of the list. */
  label: string;
}

/**
 * The home page's songs. On wide screens with a hovering pointer, one song is
 * open and the rest wait as narrow strips; pointing at or focusing a strip opens
 * it. Everywhere else a strip couldn't be opened without leaving the page, so
 * every song is open: stacked on phones, two columns from `md`. Pointing at or
 * focusing a song also fades the page background to its artwork.
 *
 * Each song is one link, so keyboard and touch need no extra controls.
 *
 * Nothing without songs, on purpose (#529): it has no heading for a text to go under, and
 * 「新しい歌」 beside it says that there are none.
 */
export function SongStage({ songs, label }: SongStageProps) {
  const [open, setOpen] = useState(0);
  if (songs.length === 0) return null;

  return (
    <>
      <Backdrop art={songs.map((song) => song.art[0])} active={open} />
      <ul
        aria-label={label}
        data-testid="song-stage"
        className="mx-auto flex w-full max-w-[1920px] flex-col gap-6 [--h:min(37.5vw,720px)] md:grid md:grid-cols-2 stage:flex stage:flex-row stage:gap-1"
      >
        {songs.map((song, index) => {
          const isOpen = index === open;
          return (
            <li
              key={song.songKey}
              data-open={isOpen}
              className={cn(
                'min-w-0 stage:basis-0 stage:transition-[flex-grow] stage:duration-[520ms] stage:ease-[cubic-bezier(.2,.8,.2,1)] motion-reduce:transition-none',
                isOpen ? 'stage:grow-[4.6]' : 'stage:grow',
              )}
            >
              <Link
                href={song.href}
                data-testid={`stage-song-${song.songKey}`}
                onMouseEnter={() => setOpen(index)}
                onFocus={() => setOpen(index)}
                className="block text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus focus-visible:-outline-offset-2"
              >
                <span className="relative block overflow-hidden stage:h-[var(--h)]">
                  <span
                    className={cn(
                      'flex stage:absolute stage:inset-y-0 stage:left-0 stage:w-full stage:min-w-[calc(var(--h)*0.5625*var(--n))] stage:transition-transform stage:duration-[520ms] stage:ease-[cubic-bezier(.2,.8,.2,1)] motion-reduce:transition-none',
                      !isOpen && 'stage:-translate-x-9',
                    )}
                    style={{ '--n': song.art.length } as React.CSSProperties}
                  >
                    {song.art.map((art) => (
                      <span
                        key={art.videoId}
                        className={cn(
                          'relative aspect-[9/16] min-w-0 max-w-[33.334%] flex-1 stage:aspect-auto stage:h-full',
                          // Any wider than 9:16 would show a Short's dark sides.
                          art.vertical ? 'stage:max-w-[calc(var(--h)*0.5625)]' : 'stage:max-w-none',
                        )}
                      >
                        <VideoArt
                          videoId={art.videoId}
                          shape="fill"
                          size="lg"
                          eager={index === 0}
                        />
                      </span>
                    ))}
                  </span>
                </span>
                <span className="block overflow-hidden px-5 pt-3 stage:whitespace-nowrap stage:px-3.5">
                  <span
                    className={cn(
                      'block truncate font-light text-[28px] text-accent leading-[1.35] tracking-[-0.03em]',
                      isOpen ? 'stage:text-4xl' : 'stage:text-ink stage:text-xl',
                    )}
                  >
                    {song.title}
                  </span>
                  <span className="block text-muted text-sm tabular-nums">{song.meta}</span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </>
  );
}

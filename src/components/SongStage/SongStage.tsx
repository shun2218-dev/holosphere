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
 * The home page's songs. From `md` up, one song is open and the rest wait as
 * narrow strips; pointing at or focusing a strip opens it and fades the page
 * background to its artwork. On phones every song is open, stacked.
 *
 * Each song is one link, so keyboard and touch need no extra controls.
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
        className="mx-auto flex w-full max-w-[1920px] flex-col gap-6 [--h:clamp(400px,37.5vw,720px)] md:flex-row md:gap-1"
      >
        {songs.map((song, index) => {
          const isOpen = index === open;
          return (
            <li
              key={song.songKey}
              data-open={isOpen}
              className={cn(
                'min-w-0 md:basis-0 md:transition-[flex-grow] md:duration-[520ms] md:ease-[cubic-bezier(.2,.8,.2,1)] motion-reduce:transition-none',
                isOpen ? 'md:grow-[4.6]' : 'md:grow',
              )}
            >
              <Link
                href={song.href}
                data-testid={`stage-song-${song.songKey}`}
                onMouseEnter={() => setOpen(index)}
                onFocus={() => setOpen(index)}
                className="block text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus focus-visible:-outline-offset-2"
              >
                <span className="relative block overflow-hidden md:h-[var(--h)]">
                  <span
                    className={cn(
                      'flex md:absolute md:inset-y-0 md:left-0 md:w-full md:min-w-[calc(var(--h)*0.5625*var(--n))] md:transition-transform md:duration-[520ms] md:ease-[cubic-bezier(.2,.8,.2,1)] motion-reduce:transition-none',
                      !isOpen && 'md:-translate-x-9',
                    )}
                    style={{ '--n': song.art.length } as React.CSSProperties}
                  >
                    {song.art.map((art) => (
                      <span
                        key={art.videoId}
                        className={cn(
                          'relative aspect-[9/16] min-w-0 max-w-[33.334%] flex-1 md:aspect-auto md:h-full',
                          // Any wider than 9:16 would show a Short's dark sides.
                          art.vertical ? 'md:max-w-[calc(var(--h)*0.5625)]' : 'md:max-w-none',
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
                <span className="block overflow-hidden px-5 pt-3 md:whitespace-nowrap md:px-3.5">
                  <span
                    className={cn(
                      'block truncate font-light text-[28px] text-accent leading-[1.35] tracking-[-0.03em]',
                      isOpen ? 'md:text-4xl' : 'md:text-ink md:text-xl',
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

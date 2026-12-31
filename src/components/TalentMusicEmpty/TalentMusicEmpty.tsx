import Link from 'next/link';

import { VideoArt } from '@/components/VideoArt/VideoArt';
import { watchUrl } from '@/domain/view/refs';
import { cn } from '@/utils/cn';

export interface NewSongView {
  id: string;
  title: string;
  /** 「歌ってみた」「オリジナル曲」 */
  kind: string;
  original: boolean;
  /** 「虎金妃笑虎・鷹嶺ルイ・12月2日」 */
  people: string;
}

export interface TalentMusicEmptyProps {
  /** 「歌ってみた・オリジナル曲の動画は、まだありません」 */
  heading: string;
  /** When they debuted, and how far the import has reached. */
  body: string;
  /** Their talent page's recent videos, or the page itself when it has none. */
  recent: { label: string; href: string };
  /** The newest songs across hololive, so the page isn't a dead end. */
  newSongs: { heading: string; sub: string; songs: readonly NewSongView[] };
}

const FOCUS =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-4';

/**
 * A music page for someone with no music videos at all yet (#428, HM-empty-sp): no
 * zeros, no tabs, just what is going on, a way to their recent videos, and the
 * newest songs from everyone else.
 */
export function TalentMusicEmpty({ heading, body, recent, newSongs }: TalentMusicEmptyProps) {
  return (
    <div data-testid="talent-music-empty" className="flex flex-col gap-12">
      <section
        aria-labelledby="talent-music-empty-heading"
        className="border-white/18 border-t pt-6"
      >
        <h2
          id="talent-music-empty-heading"
          className="font-light text-[26px] leading-[1.4] tracking-[-0.02em] lg:text-4xl"
        >
          {heading}
        </h2>
        <p className="mt-3 max-w-[40em] text-[15px] leading-[1.8]">{body}</p>
        <Link
          href={recent.href}
          data-testid="talent-music-recent-link"
          className={cn(
            'mt-6 inline-flex min-h-12 items-center justify-center bg-accent px-[26px] font-medium text-on-accent max-sm:w-full',
            FOCUS,
          )}
        >
          {recent.label}
        </Link>
      </section>
      {newSongs.songs.length > 0 ? (
        <section aria-labelledby="talent-music-new-heading" data-testid="talent-music-new-songs">
          <h2 id="talent-music-new-heading" className="font-light text-2xl tracking-[-0.02em]">
            {newSongs.heading}
          </h2>
          <p className="mt-1 text-muted text-sm">{newSongs.sub}</p>
          <ul className="mt-4 grid gap-x-6 lg:grid-cols-3">
            {newSongs.songs.map((song) => (
              <li key={song.id} className="border-white/12 border-t py-4">
                <a
                  href={watchUrl(song.id)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={cn('group grid grid-cols-[128px_minmax(0,1fr)] gap-3.5', FOCUS)}
                >
                  <VideoArt videoId={song.id} shape="wide" size="sm" />
                  <span className="flex min-w-0 flex-col text-[13px] leading-[1.6]">
                    <span className={song.original ? 'text-accent' : 'text-white/90'}>
                      {song.kind}
                    </span>
                    <span className="line-clamp-2 font-medium text-base leading-normal group-hover:text-accent">
                      {song.title}
                    </span>
                    <span className="text-muted">{song.people}</span>
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

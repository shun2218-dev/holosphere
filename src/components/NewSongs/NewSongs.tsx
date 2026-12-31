import Link from 'next/link';

import { Icon } from '@/components/ui/Icon';
import { VideoArt } from '@/components/VideoArt/VideoArt';
import { watchUrl } from '@/domain/view/refs';
import { cn } from '@/utils/cn';

export interface NewSongItem {
  id: string;
  title: string;
  /** 「オリジナル曲」「歌ってみた」 */
  kind: string;
  /** An original's badge is in the site's blue, a cover's in white. */
  original: boolean;
  /** Who is on it: 「虎金妃笑虎・鷹嶺ルイ」. */
  people: string;
  /** 「12月2日・7万回」 */
  meta: string;
}

export interface NewSongsProps {
  /** The heading's id: the home page shows this twice, once per screen size. */
  id: string;
  heading: string;
  /** 「公開日の新しい順。オリジナル曲と歌ってみたの両方を並べています。」 */
  lead: string;
  songs: readonly NewSongItem[];
  /** Said under the heading when there are no songs (#529). */
  empty: string;
  /** The catalog, newest first. */
  more: { label: string; href: string };
  /** What is left out, and when the views were read. */
  note: string | null;
  className?: string;
}

const FOCUS =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-4';

/**
 * 「新しい歌」 on the home page (#432): the newest songs, originals and covers alike,
 * each with a badge saying which. Five in a row on a PC; on a phone they scroll
 * sideways, the next card peeking in. With none, it only says so.
 */
export function NewSongs({
  id,
  heading,
  lead,
  songs,
  empty,
  more,
  note,
  className,
}: NewSongsProps) {
  const title = (
    <h2 id={id} className="font-light text-[26px] tracking-[-0.02em] md:text-[32px]">
      {heading}
    </h2>
  );
  if (songs.length === 0) {
    return (
      <section aria-labelledby={id} data-testid={id} className={className}>
        {title}
        <p className="mt-4 text-muted text-sm" data-testid={`${id}-empty`}>
          {empty}
        </p>
      </section>
    );
  }
  const moreLink = (
    <Link
      href={more.href}
      className={cn(
        'inline-flex min-h-11 items-center gap-1 text-[15px] underline underline-offset-4 hover:text-accent',
        FOCUS,
      )}
    >
      {more.label}
      <Icon name="arrow-right" />
    </Link>
  );
  return (
    <section aria-labelledby={id} data-testid={id} className={className}>
      <div className="flex flex-wrap items-baseline gap-x-5 md:flex-nowrap">
        {title}
        <p className="w-full text-[13px] text-muted md:w-auto md:text-sm">{lead}</p>
        <div className="ml-auto shrink-0 max-md:hidden">{moreLink}</div>
      </div>
      <ol className="-mr-5 mt-3.5 flex snap-x gap-3.5 overflow-x-auto pr-5 pb-2 md:mt-5 md:mr-0 md:grid md:grid-cols-5 md:gap-5 md:overflow-visible md:pr-0 md:pb-0">
        {songs.map((song) => (
          <li key={song.id} className="w-[236px] shrink-0 snap-start md:w-auto md:min-w-0">
            <a
              href={watchUrl(song.id)}
              target="_blank"
              rel="noopener noreferrer"
              className={cn('group block', FOCUS)}
            >
              <VideoArt videoId={song.id} shape="wide" size="lg" />
              <span
                className={cn(
                  'mt-2 inline-block rounded-[3px] px-2 text-xs leading-[22px]',
                  song.original ? 'bg-accent/15 text-accent' : 'bg-white/10 text-ink',
                )}
              >
                {song.kind}
              </span>
              <span className="mt-0.5 line-clamp-2 font-medium leading-normal transition-colors group-hover:text-accent motion-reduce:transition-none">
                {song.title}
              </span>
              <span className="block truncate text-[13px] text-muted">{song.people}</span>
              <span className="block text-[13px] text-muted tabular-nums">{song.meta}</span>
            </a>
          </li>
        ))}
      </ol>
      {note ? <p className="mt-3 text-[13px] text-muted max-md:hidden">{note}</p> : null}
      <div className="mt-2.5 md:hidden">{moreLink}</div>
    </section>
  );
}

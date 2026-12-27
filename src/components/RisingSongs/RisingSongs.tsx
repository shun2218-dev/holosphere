import Link from 'next/link';

export interface RisingSongItem {
  songKey: string;
  title: string;
  href: string;
  /** Localized gain, e.g. "+53.8万回". */
  gain: string;
}

export interface RisingSongsProps {
  heading: string;
  songs: readonly RisingSongItem[];
  /** Said under the heading when there are no songs (#529). */
  empty: string;
  /** What the figures cover and their date. */
  note: string | null;
}

/** Songs gaining views: a row on desktop, a list on phones. With none, it says so. */
export function RisingSongs({ heading, songs, empty, note }: RisingSongsProps) {
  const title = (
    <h2 id="rising-songs" className="mb-2 font-light text-2xl tracking-[-0.02em]">
      {heading}
    </h2>
  );
  if (songs.length === 0) {
    return (
      <section aria-labelledby="rising-songs" data-testid="rising-songs">
        {title}
        <p className="mt-4 text-muted text-sm" data-testid="rising-songs-empty">
          {empty}
        </p>
      </section>
    );
  }
  return (
    <section aria-labelledby="rising-songs" data-testid="rising-songs">
      {title}
      <ol className="flex flex-col tabular-nums md:flex-row md:flex-wrap md:gap-x-12 md:gap-y-4">
        {songs.map((song) => (
          <li
            key={song.songKey}
            className="flex min-w-0 items-center justify-between gap-4 md:block md:max-w-60"
          >
            <Link
              href={song.href}
              className="flex min-h-11 min-w-0 items-center text-[17px] transition-colors hover:text-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus motion-reduce:transition-none"
            >
              <span className="truncate">{song.title}</span>
            </Link>
            <span className="shrink-0 text-accent">{song.gain}</span>
          </li>
        ))}
      </ol>
      {note ? <p className="mt-3 text-[13px] text-muted">{note}</p> : null}
    </section>
  );
}

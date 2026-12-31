import { SongRow, type SongRowProps } from '@/components/SongRow/SongRow';
import { cn } from '@/utils/cn';

export interface SongBoardProps {
  heading: string;
  /** What the order is by. */
  sub: string;
  rows: readonly SongRowProps[];
  /** Said in place of the list when there are no songs. */
  emptyText: string;
  /** Small lines under the list: since when, and when it was calculated. */
  notes?: readonly string[];
  /** Accessible label for the ordered list. */
  listAria: string;
  /** Show only this many rows on a phone. */
  mobileVisible?: number;
  /** One id for each board on a page, such as `music-rising`. */
  testId: string;
}

/**
 * Songs in an order, under `/music`'s videos: the songs gaining views, and the songs sung most
 * widely (#159, #652). It orders songs, never talents, and shows no numbers for the places.
 */
export function SongBoard({
  heading,
  sub,
  rows,
  emptyText,
  notes = [],
  listAria,
  mobileVisible,
  testId,
}: SongBoardProps) {
  return (
    <section data-testid={testId}>
      <h2 className="font-light text-2xl leading-[1.3] tracking-[-0.02em] md:text-[28px]">
        {heading}
      </h2>
      <p className="mt-1 text-muted text-sm leading-[1.6]">{sub}</p>
      {rows.length === 0 ? (
        <p className="mt-4 text-muted text-sm" data-testid={`${testId}-empty`}>
          {emptyText}
        </p>
      ) : (
        <ol aria-label={listAria} className="mt-3.5">
          {rows.map((row, index) => (
            <li
              key={row.song.key}
              className={cn(
                'border-line border-t',
                mobileVisible !== undefined && index >= mobileVisible && 'max-md:hidden',
              )}
            >
              <SongRow {...row} />
            </li>
          ))}
        </ol>
      )}
      {notes.length > 0 ? (
        <div className="mt-3 text-[13px] text-muted" data-testid={`${testId}-notes`}>
          {notes.map((note) => (
            <p key={note}>{note}</p>
          ))}
        </div>
      ) : null}
    </section>
  );
}

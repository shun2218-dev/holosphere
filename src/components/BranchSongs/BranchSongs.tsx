import { BranchSection } from '@/components/BranchSection/BranchSection';
import { VideoArt } from '@/components/VideoArt/VideoArt';
import { watchUrl } from '@/domain/view/refs';
import type { Dictionary } from '@/i18n/types';
import { cn } from '@/utils/cn';

export interface BranchSongItem {
  id: string;
  title: string;
  /** Whose channel it is on. */
  people: string;
  /** 「2026年12月29日」 */
  date: string;
}

export interface BranchSongsProps {
  /** Newest first. A phone shows the first {@link ON_PHONE}. */
  songs: readonly BranchSongItem[];
  /** The rest, on `/music`. */
  more: { label: string; href: string };
  labels: Dictionary['branch']['songs'];
}

const ON_PHONE = 4;

/**
 * A branch's newest songs (#651): rows on a phone, three in a row from `md`. Without view
 * counts, because the only order here is the date.
 *
 * With none it shows nothing, on purpose (#651): the owner wants no empty section here.
 */
export function BranchSongs({ songs, more, labels }: BranchSongsProps) {
  if (songs.length === 0) return null;
  return (
    <BranchSection id="songs" heading={labels.heading} note={labels.note} more={more}>
      <ul className="grid gap-4 md:grid-cols-3 md:gap-x-5 md:gap-y-7">
        {songs.map(({ id, title, people, date }, index) => (
          <li key={id} className={cn('min-w-0', index >= ON_PHONE && 'max-md:hidden')}>
            <a
              href={watchUrl(id)}
              target="_blank"
              rel="noopener noreferrer"
              data-testid={`branch-song-${id}`}
              className="group grid grid-cols-[minmax(0,150px)_minmax(0,1fr)] gap-x-3 focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-4 md:block"
            >
              <VideoArt videoId={id} shape="bleed" size="lg" className="self-start" />
              <div className="min-w-0">
                <h3 className="line-clamp-2 leading-normal transition-colors [overflow-wrap:anywhere] group-hover:text-accent motion-reduce:transition-none md:mt-2.5">
                  {title}
                </h3>
                {/* Each stays whole, so a date never breaks. */}
                <span className="mt-0.5 flex flex-wrap gap-x-3 text-muted text-sm tabular-nums">
                  <span>{people}</span> <span className="whitespace-nowrap">{date}</span>
                </span>
              </div>
            </a>
          </li>
        ))}
      </ul>
    </BranchSection>
  );
}

import { LiveRow, type LiveRowData, yearIfNew } from '@/components/LiveRow/LiveRow';
import type { LivePerson } from '@/components/LiveTimeline/LiveTimeline';
import { TalentChip } from '@/components/TalentChip/TalentChip';
import type { Dictionary } from '@/i18n/types';
import { fillTemplate } from '@/utils/template';

import { RestOfLives } from './RestOfLives';

export interface SongLiveItem extends LiveRowData {
  /** The cities or stages, when they say more than the date. */
  place: string | null;
  isMedley: boolean;
  /** More than one person sang the medley, so nobody is said to have sung this song. */
  isSharedMedley: boolean;
  /** Who sang it, each with the cities when it wasn't all of them. Or how many, in words. */
  singers: readonly { person: LivePerson; cities: string | null }[] | string;
  /** Said after the singers when no source names them all. */
  unknown: string | null;
}

export interface SongLivesProps {
  /** Newest first. */
  lives: readonly SongLiveItem[];
  labels: Dictionary['music']['songHub']['lives'];
}

/** Before 「残りの{count}件を見る」. */
const SHOWN = 5;

/**
 * The lives a song was sung at (#505), one row each, newest first. The only order is the
 * date, and nobody's lives are counted.
 *
 * With none it shows nothing, on purpose (#529): only lives with a confirmed setlist are
 * known, so nobody can say that a song was never sung.
 */
export function SongLives({ lives, labels }: SongLivesProps) {
  if (lives.length === 0) return null;
  const rows = lives.map((live, index) => (
    <LiveRow
      key={live.slug}
      live={live}
      year={yearIfNew(lives, index)}
      place={live.place}
      badge={live.isMedley ? labels.medley : null}
      heading="h3"
    >
      <Singers live={live} labels={labels} />
    </LiveRow>
  ));
  return (
    <section aria-labelledby="song-lives" data-testid="song-lives">
      <h2 id="song-lives" className="font-light text-2xl tracking-[-0.02em]">
        {labels.heading}
      </h2>
      <ul className="mt-4">{rows.slice(0, SHOWN)}</ul>
      {rows.length > SHOWN ? (
        <RestOfLives label={fillTemplate(labels.more, { count: rows.length - SHOWN })}>
          {rows.slice(SHOWN)}
        </RestOfLives>
      ) : null}
      <p className="mt-4 text-[13px] text-muted">{labels.note}</p>
    </section>
  );
}

function Singers({
  live: { slug, isSharedMedley, singers, unknown },
  labels,
}: { live: SongLiveItem } & Pick<SongLivesProps, 'labels'>) {
  return (
    <>
      {typeof singers === 'string' ? (
        <p className="mt-0.5 text-muted text-sm">
          {isSharedMedley ? `${labels.medleySungBy}${singers}` : singers}
        </p>
      ) : singers.length > 0 ? (
        <div className="mt-1 flex flex-wrap gap-x-1 gap-y-1">
          {isSharedMedley ? (
            <span id={`${slug}-medley`} className="text-muted text-sm">
              {labels.medleySungBy}
            </span>
          ) : null}
          <ul
            aria-labelledby={isSharedMedley ? `${slug}-medley` : undefined}
            // Above the title's link, which covers the row.
            className="relative z-20 flex min-w-0 flex-wrap gap-x-3.5 gap-y-1"
          >
            {singers.map(({ person, cities }) => (
              <li
                key={person.id ?? person.name}
                className="flex min-w-0 max-w-full flex-wrap items-center text-muted text-sm"
              >
                {person.id === null ? (
                  person.name
                ) : (
                  <TalentChip talent={person} className="min-w-0" />
                )}
                {cities ? <span>{fillTemplate(labels.inPlaces, { places: cities })}</span> : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {unknown ? <p className="mt-0.5 text-muted text-sm">{unknown}</p> : null}
    </>
  );
}

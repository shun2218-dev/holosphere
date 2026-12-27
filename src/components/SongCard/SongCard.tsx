import Link from 'next/link';

import type { SongRef } from '@/domain/view/refs';
import { cn } from '@/utils/cn';
import { fillTemplate } from '@/utils/template';

export interface SongCardLabels {
  /** `{count}` versions of this song. */
  versions: string;
  /** One version: "1 version" in English. */
  versionsOne: string;
  /** `{count}` talents have sung it. */
  singers: string;
  /** One talent has sung it: "1 singer" in English. */
  singersOne: string;
  /** Between the two. */
  reachJoin: string;
}

export const DEFAULT_LABELS: SongCardLabels = {
  versions: '{count} versions',
  versionsOne: '1 version',
  singers: '{count} singers',
  singersOne: '1 singer',
  reachJoin: ' · ',
};

export interface SongCardProps {
  /** The song being shown — see `src/domain/view/refs.ts`. */
  song: SongRef;
  /** How many videos carry this song. */
  versionCount: number;
  /** How many distinct talents have sung it. */
  singerCount: number;
  labels?: SongCardLabels;
  className?: string;
}

/**
 * One **song** in the catalog — the work, not any one recording of it.
 *
 * The name was previously taken by the card for a single video, which is the
 * confusion this restructure exists to remove: a song is what several videos
 * are versions of, and it is addressed by a song key rather than a YouTube id
 * (`docs/OOUI_MODEL.md` §5). Freeing the name is what let this component have
 * the obvious one.
 *
 * Deliberately carries **no view count and no ranking position**. Songs may be
 * ordered by how widely they have been covered — that ranks a *work* — but the
 * card itself states reach, not standing, so it reads the same wherever it is
 * placed.
 */
export function SongCard({
  song,
  versionCount,
  singerCount,
  labels = DEFAULT_LABELS,
  className,
}: SongCardProps) {
  const versions =
    versionCount === 1
      ? labels.versionsOne
      : fillTemplate(labels.versions, { count: versionCount });
  const singers =
    singerCount === 1 ? labels.singersOne : fillTemplate(labels.singers, { count: singerCount });
  const reach = `${versions}${labels.reachJoin}${singers}`;

  const body = (
    <>
      <span className="block truncate font-semibold text-sm text-white/90">{song.displayName}</span>
      <span className="mt-0.5 block text-muted text-xs tabular-nums">{reach}</span>
    </>
  );

  const shell = cn(
    'block rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3',
    'transition hover:border-white/20 hover:bg-white/[0.05] motion-reduce:transition-none',
    className,
  );

  if (!song.href) {
    return (
      <div className={shell} data-testid={`song-card-${song.key}`}>
        {body}
      </div>
    );
  }

  return (
    <Link href={song.href} className={shell} data-testid={`song-card-${song.key}`}>
      {body}
    </Link>
  );
}

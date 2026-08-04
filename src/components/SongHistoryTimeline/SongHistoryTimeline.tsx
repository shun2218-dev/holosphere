import { Badge } from '@/components/ui/Badge';
import { Icon, type IconName } from '@/components/ui/Icon';
import {
  formatMusicDate,
  KIND_BADGE,
  type VideoCardLabels,
} from '@/components/VideoCard/VideoCard';
import type { SongHistoryMilestone } from '@/domain/song/song-history';
import type { MusicDisplayKind } from '@/domain/video/music';
import type { Locale } from '@/i18n/config';
import type { Dictionary } from '@/i18n/types';
import { cn } from '@/utils/cn';
import { fillTemplate } from '@/utils/template';

/**
 * The talent page's "song history" timeline (issue #177) — a pure Server
 * Component rendering the milestone arc from `buildSongHistory` as a vertical
 * `<ol>` with a decorative left rail and year dividers, echoing the cover
 * lineage's visual language.
 *
 * No-shaming (hard gate G6): entries sit at a **fixed** gap — time distance is
 * shown as a year label, never as a bar or a stretched space — and nothing is
 * ranked or numbered. Empty (no music) and single-entry states both render
 * cleanly.
 */
export type SongHistoryLabels = Dictionary['music']['talent']['history'];

/** One resolved timeline node — the page maps a `SongHistoryEntry` to this. */
export interface SongHistoryEntryView {
  id: string;
  title: string;
  startedAt: string;
  kind: MusicDisplayKind;
  milestones: SongHistoryMilestone[];
  yearLabel: number | null;
}

export interface SongHistoryTimelineProps {
  entries: SongHistoryEntryView[];
  /** Talent display name — fills the heading/sub/empty templates. */
  talentName: string;
  labels?: SongHistoryLabels;
  cardLabels?: VideoCardLabels;
  locale?: Locale;
  className?: string;
}

export const DEFAULT_LABELS: SongHistoryLabels = {
  heading: 'Song history',
  sub: "Milestones in {name}'s singing journey, in order.",
  empty: 'No music yet — when {name} sings, the first milestone appears here.',
  listAria: "{name}'s song milestones",
  milestones: {
    debut: 'First song',
    first_cover: 'First cover',
    first_original: 'First original',
    latest_original: 'Latest original',
  },
};

const CARD_DEFAULT_LABELS: VideoCardLabels = {
  cover: 'Cover',
  original: 'Original song',
  dance: 'Dance cover',
  views: 'Views',
  likes: 'Likes',
  comments: 'Comments',
  statHidden: 'not published',
  otherCovers: 'See other covers ({count})',
};

/** Per-milestone icon + tint (icon is `aria-hidden`; the label carries meaning). */
const MILESTONE_STYLE: Record<SongHistoryMilestone, { icon: IconName; className: string }> = {
  debut: { icon: 'star', className: 'bg-fuchsia-300/15 text-fuchsia-200' },
  first_cover: { icon: 'microphone', className: 'bg-sky-300/15 text-sky-200' },
  first_original: { icon: 'sparkles', className: 'bg-amber-300/15 text-amber-200' },
  latest_original: { icon: 'sparkle-new', className: 'bg-emerald-300/15 text-emerald-200' },
};

export function SongHistoryTimeline({
  entries,
  talentName,
  labels = DEFAULT_LABELS,
  cardLabels = CARD_DEFAULT_LABELS,
  locale = 'en',
  className,
}: SongHistoryTimelineProps) {
  return (
    <section
      aria-label={labels.heading}
      className={cn('flex flex-col gap-3', className)}
      data-testid="song-history"
    >
      <div className="flex flex-col gap-1">
        <h2 className="font-semibold text-lg text-white/90">{labels.heading}</h2>
        <p className="text-sm text-white/55">{fillTemplate(labels.sub, { name: talentName })}</p>
      </div>

      {entries.length === 0 ? (
        <p className="py-6 text-center text-sm text-white/70" data-testid="song-history-empty">
          {fillTemplate(labels.empty, { name: talentName })}
        </p>
      ) : (
        <ol
          aria-label={fillTemplate(labels.listAria, { name: talentName })}
          className="relative ml-2 flex flex-col gap-4 border-white/10 border-l pl-6"
        >
          {entries.map((entry) => (
            <li key={entry.id} className="relative" data-testid={`song-history-${entry.id}`}>
              <span
                aria-hidden="true"
                className="-left-[27px] absolute top-1.5 h-2.5 w-2.5 rounded-full border border-white/25 bg-white/15"
              />
              {entry.yearLabel !== null && (
                <p
                  className="mb-1.5 font-semibold text-white/40 text-xs tabular-nums"
                  data-testid={`song-history-year-${entry.yearLabel}`}
                >
                  {entry.yearLabel}
                </p>
              )}
              <div className="flex flex-col gap-1.5">
                <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                  {entry.milestones.map((milestone) => {
                    const style = MILESTONE_STYLE[milestone];
                    return (
                      <Badge
                        key={milestone}
                        size="sm"
                        className={style.className}
                        data-testid={`song-history-flag-${milestone}`}
                      >
                        <Icon name={style.icon} />
                        {labels.milestones[milestone]}
                      </Badge>
                    );
                  })}
                  <span
                    className={cn(
                      'inline-flex items-center rounded-full px-2 py-0.5 font-medium',
                      KIND_BADGE[entry.kind],
                    )}
                  >
                    {cardLabels[entry.kind]}
                  </span>
                  <span className="text-white/45">{formatMusicDate(entry.startedAt, locale)}</span>
                </p>
                <h3 className="line-clamp-2 font-semibold text-sm text-white/90 leading-snug">
                  <a
                    href={`https://www.youtube.com/watch?v=${entry.id}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline-offset-2 hover:text-white hover:underline"
                    data-testid={`song-history-link-${entry.id}`}
                  >
                    {entry.title}
                  </a>
                </h3>
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

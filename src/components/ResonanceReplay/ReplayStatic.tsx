import { memo } from 'react';

import { Icon } from '@/components/ui/Icon';
import type { ReplayChapterView, ReplayRacerView } from '@/db/mappers';
import type { Locale } from '@/i18n/config';
import { fillTemplate } from '@/utils/template';

import type { ResonanceReplayLabels } from './labels';
import { finalValue, racerColor } from './replay-model';

/**
 * The static, dependency-free pieces of the Resonance Replay surface:
 *
 *   - {@link ReplayStandings} — a pure-CSS horizontal bar chart of each upload's *final* tracked
 *     views. It is the **zero-JS / reduced-motion fallback** for the Canvas race (the meaning never
 *     depends on the animation) and doubles as the race's **accessible source of truth** (rendered
 *     `sr-only` while the canvas — which is `aria-hidden` — is animating).
 *   - {@link ReplayChapters} — the detected comment-velocity "fandom events" as readable cards.
 *     Interactive when an `onSeek` is provided (each card seeks the scrubber to that chapter and
 *     highlights), inert (plain cards) in the static fallback.
 *
 * Both are `memo`-ised: the player re-renders as the scrubber advances, but these props are stable,
 * so they never re-render during playback. No-shaming (principle 1): every figure is the talent's
 * **own** upload measured against their own history — never a cross-talent ranking. Null-safe (R6): a
 * hidden/absent count renders "—", never a fabricated 0.
 */

const compactFmt = (locale: Locale) =>
  new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 1 });

const chapterDateFmt = (locale: Locale) =>
  new Intl.DateTimeFormat(locale, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });

export interface ReplayStandingsProps {
  racers: ReplayRacerView[];
  labels: ResonanceReplayLabels;
  locale: Locale;
}

export const ReplayStandings = memo(function ReplayStandings({
  racers,
  labels,
  locale,
}: ReplayStandingsProps) {
  const compact = compactFmt(locale);
  const finals = racers.map((r) => finalValue(r.values));
  const max = Math.max(1, ...finals.map((v) => v ?? 0));

  return (
    <ol
      className="flex flex-col gap-2"
      aria-label={labels.standingsCaption}
      data-testid="replay-standings"
    >
      {racers.map((racer, i) => {
        const value = finals[i];
        const widthPct = value == null ? 0 : (value / max) * 100;
        const color = racerColor(i);
        return (
          <li key={racer.videoId} className="flex items-center gap-3 text-sm">
            <span
              aria-hidden="true"
              className="h-2.5 w-2.5 shrink-0 rounded-sm"
              style={{ backgroundColor: color }}
            />
            <span className="w-28 shrink-0 truncate text-white/80 sm:w-40" title={racer.title}>
              {racer.title}
            </span>
            <span
              className="h-2.5 flex-1 overflow-hidden rounded-full bg-white/5"
              aria-hidden="true"
            >
              <span
                className="block h-full rounded-full"
                style={{ width: `${widthPct}%`, backgroundColor: color }}
              />
            </span>
            <span className="w-16 shrink-0 text-right tabular-nums text-white/60">
              {value == null ? '—' : compact.format(value)}
            </span>
          </li>
        );
      })}
    </ol>
  );
});

export interface ReplayChaptersProps {
  chapters: ReplayChapterView[];
  labels: ResonanceReplayLabels;
  locale: Locale;
  /** Provided in the interactive player → cards seek the scrubber; omitted in the static fallback. */
  onSeek?: (index: number) => void;
  /** The currently-highlighted chapter (the scrubber is within it), or null. */
  activeIndex?: number | null;
}

export const ReplayChapters = memo(function ReplayChapters({
  chapters,
  labels,
  locale,
  onSeek,
  activeIndex = null,
}: ReplayChaptersProps) {
  if (chapters.length === 0) {
    return (
      <p className="py-6 text-center text-sm text-white/50" data-testid="replay-chapters-empty">
        {labels.chaptersEmpty}
      </p>
    );
  }

  const dateFmt = chapterDateFmt(locale);
  const ratioFmt = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
  const countFmt = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 });

  return (
    <ol className="flex flex-col gap-2" data-testid="replay-chapters">
      {chapters.map((chapter, i) => {
        const date = dateFmt.format(new Date(chapter.startedAt));
        const spike = fillTemplate(labels.chapterSpike, {
          ratio: ratioFmt.format(chapter.spikeRatio),
        });
        const pace = fillTemplate(labels.chapterCommentsPerDay, {
          count: countFmt.format(chapter.commentsPerDay),
        });
        const active = activeIndex === i;
        const body = (
          <>
            <Icon name="sparkles" className="mt-0.5 h-4 w-4 shrink-0" />
            <span className="min-w-0 flex-1">
              <span className="block text-xs font-medium uppercase tracking-wide text-fuchsia-300/80">
                {date}
              </span>
              <span
                className="mt-0.5 block truncate font-semibold text-white"
                title={chapter.title}
              >
                {chapter.title}
              </span>
              <span className="mt-0.5 block text-xs text-white/60">
                {spike} · {pace}
              </span>
            </span>
          </>
        );
        const cardClass = `flex w-full items-start gap-3 rounded-xl border p-3 text-left transition ${
          active
            ? 'border-fuchsia-400/60 bg-fuchsia-400/10'
            : 'border-white/10 bg-white/[0.03] hover:bg-white/[0.06]'
        }`;

        return (
          <li key={`${chapter.videoId}-${chapter.startedAt}`}>
            {onSeek ? (
              <button
                type="button"
                onClick={() => onSeek(i)}
                aria-pressed={active}
                data-testid={`replay-chapter-card-${i}`}
                className={`${cardClass} focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-fuchsia-400`}
              >
                {body}
              </button>
            ) : (
              <div className={cardClass} data-testid={`replay-chapter-card-${i}`}>
                {body}
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
});

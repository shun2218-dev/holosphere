import type { TalentReplayView } from '@/db/mappers';
import type { Locale } from '@/i18n/config';
import { fillTemplate } from '@/utils/template';

import { DEFAULT_REPLAY_LABELS, type ResonanceReplayLabels } from './labels';
import { ResonanceReplayPlayer } from './ResonanceReplayPlayer';

/**
 * Resonance Replay (#134, epic #131 "The Time Machine") — the flagship, scrubbable, chapter-annotated
 * replay of a talent's journey. A **Server Component** that owns the one decision worth keeping off
 * the client: *is there a story to tell yet?*
 *
 * The bounded payload comes pre-computed from the cached, per-talent `talent_replay` rollup
 * (`getTalentReplay` → `'use cache'` + `talentTag(id)`); there is **no request-path fetching or
 * downsampling** here (#134 AC; ARCHITECTURE §3). When the rollup is absent — the reality until the
 * metrics sweep has populated enough history — this renders a pure-HTML, encouraging empty state and
 * ships **no** player JS at all. Only when there is a real frame grid (`frameCount ≥ 2`, at least one
 * racer) does it hand off to the {@link ResonanceReplayPlayer} client island, which renders the
 * Canvas race for capable clients and a zero-JS static fallback everywhere else.
 *
 * No-shaming (principle 1): the race is the talent's **own** uploads racing each other, never a
 * cross-talent ranking. The empty state is encouraging ("more to come"), never a zero or a deficit.
 */
export interface ResonanceReplayProps {
  /** Pre-aggregated payload from `getTalentReplay` (already bounded, strict, serializable). */
  replay: TalentReplayView;
  /** Talent display name — woven into the intro/empty copy and the race's accessible label. */
  talentName: string;
  /** Locale-resolved strings. Defaults to English so the component stands alone. */
  labels?: ResonanceReplayLabels;
  /** Active locale — drives `Intl` number/date formatting. */
  locale?: Locale;
  className?: string;
}

export function ResonanceReplay({
  replay,
  talentName,
  labels = DEFAULT_REPLAY_LABELS,
  locale = 'en',
  className,
}: ResonanceReplayProps) {
  const hasStory =
    replay.frameCount >= 2 &&
    replay.racers.length > 0 &&
    replay.startedAt != null &&
    replay.endedAt != null;

  if (!hasStory) {
    return (
      <figure className={className} data-testid="resonance-replay">
        <div
          className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-white/10 bg-white/[0.02] px-6 py-12 text-center"
          data-testid="resonance-replay-empty"
        >
          <span aria-hidden="true" className="text-3xl opacity-70">
            ⏳
          </span>
          <p className="text-sm font-semibold text-white/80">{labels.emptyTitle}</p>
          <p className="max-w-md text-sm text-white/50">
            {fillTemplate(labels.empty, { name: talentName })}
          </p>
        </div>
      </figure>
    );
  }

  return (
    <figure className={className} data-testid="resonance-replay">
      <p className="mb-5 max-w-2xl text-sm text-white/60">
        {fillTemplate(labels.intro, { name: talentName })}
      </p>
      <ResonanceReplayPlayer
        racers={replay.racers}
        chapters={replay.chapters}
        // `hasStory` guarantees these bounds are non-null.
        startedAt={replay.startedAt as string}
        endedAt={replay.endedAt as string}
        frameCount={replay.frameCount}
        spikeMultiplier={replay.spikeMultiplier}
        minCommentVelocity={replay.minCommentVelocity}
        computedAt={replay.computedAt}
        labels={labels}
        locale={locale}
        talentName={talentName}
      />
    </figure>
  );
}

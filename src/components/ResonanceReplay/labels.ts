import type { Dictionary } from '@/i18n/types';

/**
 * Shared label contract for the Resonance Replay family (server empty-state, the
 * Canvas race + scrubber island, and the static zero-JS fallback). Kept in its own
 * module — no `'use client'`, no React — so every surface can import the type and the
 * English defaults without a circular dependency, mirroring `GrowthTrendChart/labels.ts`.
 */
export type ResonanceReplayLabels = Dictionary['resonanceReplay'];

/** English source of truth — also the standalone default so the component works alone. */
export const DEFAULT_REPLAY_LABELS: ResonanceReplayLabels = {
  emptyTitle: 'The journey is still being written',
  empty:
    'Once a few sweeps of view and comment history land, this replays {name}’s journey — the uploads racing each other and the moments the fandom showed up. Check back soon.',
  intro:
    'Replay {name}’s journey: their uploads racing for views over their whole tracked era, with the moments the conversation surged marked as chapters.',
  play: 'Play',
  pause: 'Pause',
  restart: 'Restart',
  scrubberLabel: 'Scrub through the journey',
  raceAria: 'Bar-chart race of {name}’s uploads by view count over time',
  standingsCaption: 'Tracked uploads and their view counts at the end of the replay',
  chaptersHeading: 'Fandom events',
  chaptersSub:
    'Moments the conversation surged far past normal — found in the data, never hand-labelled.',
  chaptersEmpty: 'No standout conversation surges detected yet — the quiet eras count too.',
  chapterSpike: '{ratio}× normal conversation',
  chapterCommentsPerDay: '{count} comments/day at the peak',
  chapterPinAria: 'Chapter: {title}, {ratio}× normal conversation on {date}',
  detectionNote:
    'Chapters mark uploads whose comment pace surged to at least {multiplier}× their own normal (and cleared {floor} comments/day) — a data signal, not a stated reason.',
  dataAsOf: 'Data as of {date}',
  cadence: 'Updated twice daily.',
};

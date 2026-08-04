/**
 * Song-history milestones (epic #153, issue #177) — the pure builder behind the
 * talent page's "song history" timeline: a talent's singing journey told as a
 * short chronological arc of milestone moments (debut song → first cover →
 * first original → latest original), not their whole discography (that is the
 * grid below). Keeping it to milestones makes the timeline glanceable and
 * non-redundant with the catalog grid.
 *
 * Framework-free like every `src/domain/` builder — no DOM, no I/O, no
 * wall-clock. No-shaming holds structurally: entries are ordered by time only,
 * carry no rank or metric, and the timeline renders them at a fixed spacing
 * (time distance is a year label, never a bar length — hard gate G6).
 *
 *   - **Chronological, deterministically.** Ascending `startedAt`, tie-broken by
 *     id (shared `chronoCompare`).
 *   - **A moment can carry several flags.** A debut that is also the first cover
 *     is one entry with both flags. `latest_original` is only added when there
 *     is more than one original (otherwise it is just the first original).
 *   - **Year labels** mark where the arc crosses into a new calendar year (UTC),
 *     the same divider vocabulary as the cover lineage.
 */

import {
  type MusicDisplayKind,
  type MusicKind,
  type MusicVideo,
  musicKindOf,
  songDisplayKindOf,
} from '../video/music';
import { chronoCompare } from './song-lineage';

/** A milestone flag a history entry can carry (a single entry may carry several). */
export type SongHistoryMilestone = 'debut' | 'first_cover' | 'first_original' | 'latest_original';

/** One node on the timeline: a milestone video plus its flags and year divider. */
export interface SongHistoryEntry {
  video: MusicVideo;
  /**
   * Badge kind for display: 踊ってみた reads as `dance`, else the stored cover/original
   * category ({@link songDisplayKindOf}, #187). The internal milestone detection below still
   * uses the two-value {@link musicKindOf}, so "first cover"/"first original" are unaffected.
   */
  kind: MusicDisplayKind;
  /** Every milestone this video represents, in a stable order. */
  milestones: SongHistoryMilestone[];
  /** Set when this entry opens a new calendar year (UTC); else null. */
  yearLabel: number | null;
}

const yearOf = (video: MusicVideo): number => new Date(video.startedAt).getUTCFullYear();

/** The flag emission order, so a multi-flag entry always lists them the same way. */
const MILESTONE_ORDER: SongHistoryMilestone[] = [
  'debut',
  'first_cover',
  'first_original',
  'latest_original',
];

/**
 * Build the milestone arc for a talent's music videos. Returns `[]` for an empty
 * input. The result is ascending and deduplicated: each milestone video appears
 * once, carrying all the flags it earns.
 */
export function buildSongHistory(videos: readonly MusicVideo[]): SongHistoryEntry[] {
  if (videos.length === 0) return [];

  const ordered = [...videos].sort(chronoCompare);
  const kindOf = (video: MusicVideo): MusicKind => musicKindOf(video.tags) ?? 'cover';

  const debut = ordered[0];
  const firstCover = ordered.find((video) => kindOf(video) === 'cover') ?? null;
  const originals = ordered.filter((video) => kindOf(video) === 'original');
  const firstOriginal = originals[0] ?? null;
  const latestOriginal = originals.length > 1 ? originals[originals.length - 1] : null;

  // Map each milestone video id → the flags it earns.
  const flagsById = new Map<string, Set<SongHistoryMilestone>>();
  const flag = (video: MusicVideo | null, milestone: SongHistoryMilestone): void => {
    if (!video) return;
    const set = flagsById.get(video.id) ?? new Set<SongHistoryMilestone>();
    set.add(milestone);
    flagsById.set(video.id, set);
  };
  flag(debut, 'debut');
  flag(firstCover, 'first_cover');
  flag(firstOriginal, 'first_original');
  flag(latestOriginal, 'latest_original');

  // Emit the flagged videos in chronological order (they are a subset of
  // `ordered`, so iterating `ordered` keeps the arc sorted and deterministic).
  let previousYear: number | null = null;
  const entries: SongHistoryEntry[] = [];
  for (const video of ordered) {
    const flags = flagsById.get(video.id);
    if (!flags) continue;
    const year = yearOf(video);
    const yearLabel = year !== previousYear ? year : null;
    previousYear = year;
    entries.push({
      video,
      kind: songDisplayKindOf(video),
      milestones: MILESTONE_ORDER.filter((milestone) => flags.has(milestone)),
      yearLabel,
    });
  }
  return entries;
}

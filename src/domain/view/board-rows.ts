import { type TalentRef, type TalentRefSource, talentRef, type VideoRef, videoRef } from './refs';

/**
 * The shape the curated snapshots (`now_rising`, `comebacks`, `predictions`)
 * store: object **ids** plus the entry's own metrics. Display fields are never
 * persisted, so they cannot go stale.
 */
export interface BoardEntry {
  talentId: string;
  videoId: string;
  title: string;
}

/** One entry resolved into the refs its board renders through. */
export interface BoardRow<E> {
  entry: E;
  /**
   * The entry's position in the **original** list. Ranks are derived from this,
   * so dropping an unknown talent leaves the remaining ranks where they were
   * rather than silently promoting everything below it.
   */
  index: number;
  talent: TalentRef;
  video: VideoRef;
}

export interface WithObjectRefsOptions {
  /**
   * Builds the path to a talent's page. Supplied by the caller because the URL
   * needs the request locale and this module is deliberately locale-free.
   * Omitting it renders talents as plain text — correct only where there is
   * nowhere to go.
   */
  talentHref?: (talentId: string) => string;
}

/**
 * Resolve snapshot entries into {@link BoardRow}s, dropping any whose talent is
 * not in the roster.
 *
 * The analytics page ran this same flatMap-and-enrich three times, once per
 * board, each rebuilding `talentName` / `talentColor` / the watch URL by hand.
 *
 * **Dropping** — rather than falling back to {@link talentRef}'s unknown-talent
 * rendering — is the pre-existing and deliberate behavior for these boards: a
 * curated cross-roster board that names a talent we have no row for would show
 * a bare slug where a name belongs. The music surfaces make the opposite call
 * (they show every video, so an unknown host degrades to its id); both are
 * intentional, which is why the fallback lives in `talentRef` and the drop
 * lives here.
 */
export function withObjectRefs<E extends BoardEntry>(
  entries: readonly E[],
  talentsById: ReadonlyMap<string, TalentRefSource>,
  options: WithObjectRefsOptions = {},
): BoardRow<E>[] {
  return entries.flatMap((entry, index) => {
    const talent = talentsById.get(entry.talentId);
    if (!talent) return [];
    return [
      {
        entry,
        index,
        talent: talentRef(entry.talentId, talent, options.talentHref?.(entry.talentId)),
        video: videoRef(entry.videoId, entry.title),
      },
    ];
  });
}

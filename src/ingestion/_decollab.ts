/**
 * Deterministic "decollab" filter — strips *phantom* participants the LLM
 * extracted from a cover / dance title where another talent is merely **credited
 * as the original artist** but does not actually appear, e.g.
 *
 *   "踊ってみた Go-Getters by Mori Calliope"  (host danced to Mori's song; Mori absent)
 *   "ビビデバ / 星街すいせい  full covered by ねね"  (host covered Suisei's song; Suisei absent)
 *   "ぼたん先輩のHOLD ME 踊ってみた"           (host danced to Botan's song; Botan absent)
 *
 * Those phantom participants pollute the collaboration graph, the branch matrix,
 * and per-talent collab counts with edges that never happened.
 *
 * The filter is deliberately **high-precision and conservative** — it would
 * rather leave a phantom in place than wrongly demote a real collaboration:
 *
 *   1. The title must carry a cover / dance "performance artifact" marker.
 *   2. The title must carry NO duet / co-performer marker (`×`, `with`, `feat`…),
 *      so genuine duet covers ("常闇トワ × 大神ミオ (cover)", "miComet 踊ってみた",
 *      "ray / covered by ホロライブ0期生") are always kept.
 *   3. A co-participant is stripped only when their *own* name surfaces verbatim
 *      in such a title — i.e. they are the credited source artist. Real duets
 *      title themselves with unit names / group labels, so their members' full
 *      names are absent and they survive.
 *
 * Ambiguous titles (no name match, casual nicknames) are left untouched by
 * design: under-repair is acceptable, false repair is not.
 *
 * Pure and dependency-free so the ingestion paths, the repair script, and unit
 * tests all share one source of truth.
 */

/** Cover / dance "performance artifact" markers. Kept tight on purpose — bare
 *  "dance"/"ダンス"/"歌った" are too broad and would catch ordinary collabs. */
const COVER_MARKERS: readonly RegExp[] = [
  /歌ってみた/,
  /うたってみた/,
  /歌ってみました/,
  /歌わせて/,
  /踊ってみた/,
  /おどってみた/,
  /踊らせて/,
  /カバー/,
  /ダンスカバー/,
  /\bcover(?:ed|s)?\b/i,
  /\bdance cover\b/i,
  /\bMV\b/,
];

/** Duet / co-performer markers — their presence protects a real collaboration
 *  from ever being stripped. */
const DUET_MARKERS: readonly RegExp[] = [/[×✕╳✗]/, /\bwith\b/i, /\bfeat\.?\b/i, /\bft\.?\b/i];

/** Lookup of a talent id to the verbatim name strings to match in a title
 *  (typically `[name]` at ingestion, `[name, nameJp]` in the repair script). */
export type TalentNameLookup = (id: string) => readonly string[];

export function hasCoverMarker(title: string): boolean {
  return COVER_MARKERS.some((re) => re.test(title));
}

export function hasDuetMarker(title: string): boolean {
  return DUET_MARKERS.some((re) => re.test(title));
}

/**
 * Return `participantIds` with phantom source-artist co-participants removed.
 * The host is always retained; a stream reduced to the host alone becomes a
 * `solo` once `kind` is recomputed from the result. The input array is never
 * mutated, and is returned unchanged whenever nothing qualifies.
 */
export function stripPhantomParticipants(
  title: string,
  hostId: string,
  participantIds: readonly string[],
  names: TalentNameLookup,
): string[] {
  const coParticipants = participantIds.filter((id) => id !== hostId);
  if (coParticipants.length === 0) return [...participantIds];
  if (!hasCoverMarker(title) || hasDuetMarker(title)) return [...participantIds];

  const phantom = new Set(
    coParticipants.filter((id) =>
      names(id).some((name) => name.length >= 2 && title.includes(name)),
    ),
  );
  if (phantom.size === 0) return [...participantIds];

  return participantIds.filter((id) => id === hostId || !phantom.has(id));
}

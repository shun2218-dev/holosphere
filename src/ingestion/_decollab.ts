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
 *   3. A co-participant is stripped only when their *own* name surfaces in such a
 *      title AND stands **isolated** — not adjacent (through a performer-list
 *      connector like "・", "＆", "/", "covered by") to any other roster name.
 *      Names listed together ("【すいせい・ねね】", "covered by A＆B", group covers)
 *      read as co-performers and survive; a lone credited artist is the source.
 *
 * Ambiguous titles (no name match, casual nicknames) are left untouched by
 * design: under-repair is acceptable, false repair is not.
 *
 * It only reads titles. `_generation-links.ts` removes generation-mates who are
 * only in a description's profile links (#336).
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

/**
 * Gap that may separate two talent names while still reading as a single
 * **performer credit list** ("covered by A＆B", "【すいせい・ねね】", "A/B/C",
 * "そらとAZKi") — a name adjacent to another roster member's name through one of
 * these is a co-performer, NOT an absent source artist. Kept short so only
 * genuinely adjacent names cluster.
 */
const NAME_CONNECTOR = /^[\s　/／・･•‧./。．＆&、，,＋+×✕✖╳✗╱xXと\-–—|｜#＃@♡♥❤]{0,4}$/;

interface Span {
  start: number;
  end: number;
}

/** Every case-insensitive occurrence (≥2 chars) of any of `names` in the
 *  (already-lower-cased) title. Offsets index the original title — lower-casing
 *  these scripts is length-preserving. All occurrences matter: a name often
 *  appears both in a hashtag and in the performer-credit bracket. */
function allSpans(lowerTitle: string, names: readonly string[]): Span[] {
  const spans: Span[] = [];
  for (const raw of names) {
    if (raw.length < 2) continue;
    const name = raw.toLowerCase();
    for (let i = lowerTitle.indexOf(name); i >= 0; i = lowerTitle.indexOf(name, i + name.length)) {
      spans.push({ start: i, end: i + name.length });
    }
  }
  return spans;
}

/** True when two distinct spans are separated only by performer-list connectors
 *  (or overlap) — i.e. they read as one credit list. */
function isAdjacent(a: Span, b: Span, title: string): boolean {
  if (a.start === b.start) return false; // same occurrence
  const [left, right] = a.start < b.start ? [a, b] : [b, a];
  if (right.start <= left.end) return true; // overlapping names
  return NAME_CONNECTOR.test(title.slice(left.end, right.start));
}

export function hasCoverMarker(title: string): boolean {
  return COVER_MARKERS.some((re) => re.test(title));
}

export function hasDuetMarker(title: string): boolean {
  return DUET_MARKERS.some((re) => re.test(title));
}

/**
 * Return `participantIds` with phantom source-artist co-participants removed.
 *
 * A co-participant is phantom only when (a) the title is a cover/dance artifact
 * with no duet marker, (b) their own name surfaces in the title, AND (c) that
 * name stands **isolated** — not adjacent to ANY roster member's name through a
 * performer-list connector. Names appearing in a credit list ("covered by
 * ねね＆ラミィ", "【星街すいせい・桃鈴ねね】", "A/B/C") are co-performers and are kept.
 *
 * `rosterNames` is the pool of names used for the adjacency check — pass the
 * whole roster so a performer credited beside a *non-participant* roster member
 * is still recognised as a co-performer. When omitted it falls back to the
 * participants' own names. The host is always retained; a stream reduced to the
 * host alone becomes `solo` once `kind` is recomputed. The input is never
 * mutated, and is returned unchanged whenever nothing qualifies.
 */
export function stripPhantomParticipants(
  title: string,
  hostId: string,
  participantIds: readonly string[],
  names: TalentNameLookup,
  rosterNames?: readonly string[],
): string[] {
  const coParticipants = participantIds.filter((id) => id !== hostId);
  if (coParticipants.length === 0) return [...participantIds];
  if (!hasCoverMarker(title) || hasDuetMarker(title)) return [...participantIds];

  const lowerTitle = title.toLowerCase();

  // Every roster name occurrence to test adjacency against.
  const adjacencyNames = rosterNames ?? participantIds.flatMap((id) => names(id));
  const rosterSpans = allSpans(lowerTitle, adjacencyNames);

  const phantom = new Set(
    coParticipants.filter((id) => {
      const spans = allSpans(lowerTitle, names(id));
      if (spans.length === 0) return false; // name not credited at all → keep
      // Keep if any occurrence sits beside another roster name (a performer list).
      const credited = spans.some((span) =>
        rosterSpans.some((other) => isAdjacent(span, other, title)),
      );
      return !credited;
    }),
  );
  if (phantom.size === 0) return [...participantIds];

  return participantIds.filter((id) => id === hostId || !phantom.has(id));
}

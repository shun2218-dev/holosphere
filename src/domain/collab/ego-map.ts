/**
 * The geometry of the collab view's "one talent in the middle" map (#418).
 *
 * The chosen talent sits at the centre; their partners sit around them, **nearer
 * and with a thicker line the more sessions the two shared**. Rings mark round
 * counts, so the distance can be read as a number.
 *
 * The partner counts are not computed here: the caller passes the talent's
 * collaborators from `buildTalentProfile`, the same list (and order) the talent
 * page's collaborators section shows. That is also what `buildCollaborationGraph`
 * puts on the edge between the two — `ego-map.test.ts` pins that they agree. Only the
 * graph has an edge between the two who share a channel (#541).
 *
 * Coordinates are in a square box {@link EGO_BOX} units wide, centre at its middle,
 * so the component can place everything in percentages and the map scales with its
 * column (720px on a PC, the page width on a phone). Pure and deterministic.
 */

/** The width and height of the box the coordinates are in. */
export const EGO_BOX = 1000;

const CENTRE = EGO_BOX / 2;

/** How many partners the map shows: the same 8 as the talent page's collaborators. */
export const EGO_PARTNER_LIMIT = 8;

/** Distance from the centre of a partner with the most shared sessions. */
const NEAREST = 240;
/** Distance a partner with no shared sessions would be at; nobody on the map is. */
const FARTHEST = 400;
/** Avatar widths, for the fewest and the most shared sessions. */
const SMALLEST = 72;
const LARGEST = 111;
/** Line widths, for the fewest and the most shared sessions. */
const THINNEST = 2;
const THICKEST = 10;
/** Straight up, where the rings' counts are written. */
const UP = -90;

export interface EgoPartnerInput {
  talentId: string;
  /** Sessions the two were both in (#426, `collab-sessions.ts`): the talent page's count. */
  sessions: number;
}

export interface EgoPartner {
  talentId: string;
  sessions: number;
  /** The centre of their avatar. */
  x: number;
  y: number;
  /** Distance from the centre of the map. */
  distance: number;
  /** Degrees, clockwise from the right (the SVG convention). */
  angle: number;
  /** Width of their avatar. */
  size: number;
  /** Width of the line to the centre. */
  lineWidth: number;
  /** `sessions` as a share of the most anyone shares, 0–1: the bar in the list. */
  share: number;
}

export interface EgoRing {
  /** The count of shared sessions a partner on this ring has. */
  count: number;
  radius: number;
}

export interface EgoMap {
  /** Most shared sessions first, at most {@link EGO_PARTNER_LIMIT}. */
  partners: EgoPartner[];
  /** Largest count first (the innermost ring first). Empty with no partners. */
  rings: EgoRing[];
  /** The most sessions anyone shared with the centre; 0 with no partners. */
  max: number;
}

/** A partner's distance from the centre: nearer for more shared sessions. */
const distanceFor = (count: number, max: number): number =>
  NEAREST + (FARTHEST - NEAREST) * (1 - count / max);

/**
 * A round step for the rings: 1, 2 or 5 times a power of ten, so that there are
 * about three rings, at whole counts (641 → 200: rings at 600, 400 and 200).
 */
export function ringStep(max: number): number {
  if (max <= 1) return 1;
  const rough = max / 3;
  const power = 10 ** Math.floor(Math.log10(rough));
  // The candidate nearest a third of the largest count; the smaller one on a tie.
  let step = [1, 2, 5, 10]
    .map((m) => m * power)
    .reduce((best, candidate) =>
      Math.abs(candidate - rough) < Math.abs(best - rough) ? candidate : best,
    );
  step = Math.max(1, Math.round(step));
  // Never more than three rings: a fourth and fifth crowd each other's counts on a
  // phone (10 → 5, not 2; 100 → 50, not 20).
  while (Math.floor(max / step) > MAX_RINGS) step = nextRoundStep(step);
  return step;
}

/** At most this many rings. */
const MAX_RINGS = 3;

/** The next of 1, 2, 5, 10, 20, 50, … after `step`. */
function nextRoundStep(step: number): number {
  const power = 10 ** Math.floor(Math.log10(step));
  const mantissa = Math.round(step / power);
  return mantissa === 1 ? 2 * power : mantissa === 2 ? 5 * power : 10 * power;
}

/**
 * The slot each rank goes in. The slots are evenly spaced, and consecutive ranks
 * skip about three-eighths of the way round, so that the nearest partners aren't
 * all on one side and neighbours are at least 360/n degrees apart.
 */
function slotOrder(count: number): number[] {
  if (count <= 2) return Array.from({ length: count }, (_, index) => index);
  let skip = Math.max(1, Math.round(count * 0.382));
  const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
  while (gcd(skip, count) !== 1) skip += 1;
  return Array.from({ length: count }, (_, rank) => (rank * skip) % count);
}

const round = (value: number): number => Math.round(value * 100) / 100;

/**
 * Lay out the partners around the centre. Partners with no shared sessions are
 * left out; the rest are sorted most first (the caller's order breaks ties), and
 * only the first {@link EGO_PARTNER_LIMIT} are kept.
 */
export function buildEgoMap(
  collaborators: readonly EgoPartnerInput[],
  limit: number = EGO_PARTNER_LIMIT,
): EgoMap {
  const kept = collaborators
    .map((partner, index) => ({ partner, index }))
    .filter(({ partner }) => partner.sessions > 0)
    .sort((a, b) => b.partner.sessions - a.partner.sessions || a.index - b.index)
    .slice(0, Math.max(0, limit))
    .map(({ partner }) => partner);
  if (kept.length === 0) return { partners: [], rings: [], max: 0 };

  const max = kept[0].sessions;
  const slots = slotOrder(kept.length);
  const partners = kept.map((partner, rank): EgoPartner => {
    const share = partner.sessions / max;
    const distance = distanceFor(partner.sessions, max);
    // The slots leave straight up free, halfway between two of them, for the
    // rings' counts; the partner with the most shared sessions is just right of it.
    const angle = UP + 180 / kept.length + (slots[rank] * 360) / kept.length;
    const radians = (angle * Math.PI) / 180;
    return {
      talentId: partner.talentId,
      sessions: partner.sessions,
      x: round(CENTRE + distance * Math.cos(radians)),
      y: round(CENTRE + distance * Math.sin(radians)),
      distance: round(distance),
      angle: round(angle),
      size: round(SMALLEST + (LARGEST - SMALLEST) * share),
      lineWidth: round(THINNEST + (THICKEST - THINNEST) * share),
      share,
    };
  });

  const step = ringStep(max);
  const rings: EgoRing[] = [];
  for (let count = Math.floor(max / step) * step; count > 0; count -= step) {
    rings.push({ count, radius: round(distanceFor(count, max)) });
  }

  return { partners, rings, max };
}

/**
 * The talent chosen by `?talent=`, or null: an absent, repeated-but-empty or
 * unknown id means nobody is chosen, so a stale or mistyped link still shows the
 * view.
 */
export function parseEgoTalent(
  value: string | string[] | undefined,
  knownIds: ReadonlySet<string>,
): string | null {
  const first = Array.isArray(value) ? value[0] : value;
  return first && knownIds.has(first) ? first : null;
}

/** The centre of the map, for the component. */
export const EGO_CENTRE = CENTRE;

// ---------------------------------------------------------------------------
// Nobody chosen yet (#491, design B-1)
// ---------------------------------------------------------------------------

/**
 * The rings of the map with nobody in the middle: the same frame as a chosen talent's
 * (the outermost at the farthest a partner can be, the innermost at the nearest), with
 * no counts on them, since nobody's collabs are being measured.
 */
export const ENTRY_RINGS: readonly number[] = [FARTHEST, 312, 224];

/** The ring the suggested people sit on: between the outer two. */
export const ENTRY_RADIUS = 344;

export interface EntryPlace {
  /** The centre of their avatar. */
  x: number;
  y: number;
}

/**
 * Where each of `count` suggested people goes: evenly round {@link ENTRY_RADIUS}, the
 * first straight up and the rest clockwise in the order given (roster order: not a
 * ranking, `docs/OOUI_MODEL.md` §6.1). No lines and no distances: nobody is nearer.
 */
export function entryPlaces(count: number): EntryPlace[] {
  return Array.from({ length: Math.max(0, count) }, (_, index) => {
    const radians = ((UP + (index * 360) / count) * Math.PI) / 180;
    return {
      x: round(CENTRE + ENTRY_RADIUS * Math.cos(radians)),
      y: round(CENTRE + ENTRY_RADIUS * Math.sin(radians)),
    };
  });
}

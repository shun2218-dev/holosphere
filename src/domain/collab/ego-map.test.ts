import { describe, expect, it } from 'vitest';

import { HOLOLIVE_DATASET } from '@/data/hololive';

import { buildCollaborationGraph } from '../graph-build';
import { buildTalentProfile } from '../talent/talent-profile';
import {
  buildEgoMap,
  EGO_BOX,
  EGO_PARTNER_LIMIT,
  ENTRY_RADIUS,
  ENTRY_RINGS,
  entryPlaces,
  parseEgoTalent,
  ringStep,
} from './ego-map';

const partner = (talentId: string, sessions: number) => ({ talentId, sessions });

const centre = EGO_BOX / 2;
const distanceOf = (p: { x: number; y: number }) => Math.hypot(p.x - centre, p.y - centre);

describe('buildEgoMap', () => {
  it('puts partners with more shared streams nearer, larger and with thicker lines', () => {
    const { partners, max } = buildEgoMap([partner('a', 10), partner('b', 641), partner('c', 222)]);
    expect(max).toBe(641);
    expect(partners.map((p) => p.talentId)).toEqual(['b', 'c', 'a']);
    for (let i = 1; i < partners.length; i += 1) {
      expect(partners[i].distance).toBeGreaterThan(partners[i - 1].distance);
      expect(partners[i].size).toBeLessThan(partners[i - 1].size);
      expect(partners[i].lineWidth).toBeLessThan(partners[i - 1].lineWidth);
    }
    expect(partners[0].share).toBe(1);
  });

  it('places each partner at its distance from the centre, inside the box', () => {
    const { partners } = buildEgoMap(
      Array.from({ length: 12 }, (_, i) => partner(`t${i}`, 100 - i * 8)),
    );
    for (const p of partners) {
      expect(distanceOf(p)).toBeCloseTo(p.distance, 1);
      expect(p.x - p.size / 2).toBeGreaterThanOrEqual(0);
      expect(p.x + p.size / 2).toBeLessThanOrEqual(EGO_BOX);
      expect(p.y - p.size / 2).toBeGreaterThanOrEqual(0);
      expect(p.y + p.size / 2).toBeLessThanOrEqual(EGO_BOX);
    }
  });

  it('keeps at most the limit, and spreads them evenly round the centre', () => {
    const { partners } = buildEgoMap(
      Array.from({ length: 12 }, (_, i) => partner(`t${i}`, 100 - i)),
    );
    expect(partners).toHaveLength(EGO_PARTNER_LIMIT);
    const angles = partners.map((p) => ((p.angle % 360) + 360) % 360).sort((a, b) => a - b);
    const gaps = angles.map((a, i) => (i === 0 ? a + 360 - angles.at(-1)! : a - angles[i - 1]));
    for (const gap of gaps) expect(gap).toBeCloseTo(360 / EGO_PARTNER_LIMIT, 5);
  });

  it('does not put the two nearest partners next to each other', () => {
    const { partners } = buildEgoMap(
      Array.from({ length: 8 }, (_, i) => partner(`t${i}`, 100 - i)),
    );
    const gap = Math.abs(partners[0].angle - partners[1].angle) % 360;
    expect(Math.min(gap, 360 - gap)).toBeGreaterThan(360 / 8);
  });

  it.each([1, 2, 3, 5, 8])('leaves straight up free for the rings’ counts (%i partners)', (n) => {
    const { partners } = buildEgoMap(Array.from({ length: n }, (_, i) => partner(`t${i}`, 50 - i)));
    for (const p of partners) {
      const fromUp = Math.abs(((((p.angle + 90) % 360) + 540) % 360) - 180);
      expect(fromUp).toBeGreaterThanOrEqual(Math.min(180, 180 / n) - 1e-9);
    }
  });

  it('keeps the caller’s order for equal counts', () => {
    const { partners } = buildEgoMap([partner('x', 5), partner('y', 5), partner('z', 5)]);
    expect(partners.map((p) => p.talentId)).toEqual(['x', 'y', 'z']);
    // All equally near.
    expect(new Set(partners.map((p) => p.distance)).size).toBe(1);
  });

  it('labels rings at round counts, innermost first, all within the partners’ range', () => {
    const { rings } = buildEgoMap([partner('a', 641), partner('b', 222)]);
    expect(rings.map((r) => r.count)).toEqual([600, 400, 200]);
    for (let i = 1; i < rings.length; i += 1) {
      expect(rings[i].radius).toBeGreaterThan(rings[i - 1].radius);
    }
  });

  it('leaves out partners with no shared streams, and is empty with none', () => {
    expect(buildEgoMap([partner('a', 0)])).toEqual({ partners: [], rings: [], max: 0 });
    expect(buildEgoMap([])).toEqual({ partners: [], rings: [], max: 0 });
  });

  it('handles a single partner', () => {
    const { partners, rings } = buildEgoMap([partner('a', 1)]);
    expect(partners).toHaveLength(1);
    expect(rings).toEqual([{ count: 1, radius: partners[0].distance }]);
  });
});

describe('entryPlaces (#491)', () => {
  it('puts eight evenly round one ring, the first straight up, clockwise', () => {
    const places = entryPlaces(8);
    expect(places).toHaveLength(8);
    expect(places[0]).toEqual({ x: EGO_BOX / 2, y: EGO_BOX / 2 - ENTRY_RADIUS });
    // The second is up and to the right; the fifth straight down.
    expect(places[1].x).toBeGreaterThan(EGO_BOX / 2);
    expect(places[1].y).toBeLessThan(EGO_BOX / 2);
    expect(places[4].x).toBeCloseTo(EGO_BOX / 2);
    expect(places[4].y).toBeCloseTo(EGO_BOX / 2 + ENTRY_RADIUS);
    for (const place of places) {
      expect(Math.hypot(place.x - EGO_BOX / 2, place.y - EGO_BOX / 2)).toBeCloseTo(ENTRY_RADIUS, 1);
    }
  });

  it('spreads fewer the same way, and nobody gives no places', () => {
    expect(entryPlaces(1)).toEqual([{ x: EGO_BOX / 2, y: EGO_BOX / 2 - ENTRY_RADIUS }]);
    const three = entryPlaces(3);
    expect(three[1].y).toBeCloseTo(three[2].y);
    expect(three[1].x + three[2].x).toBeCloseTo(EGO_BOX);
    expect(entryPlaces(0)).toEqual([]);
  });

  it('keeps the ring between the outer two of the frame', () => {
    expect(ENTRY_RADIUS).toBeLessThan(ENTRY_RINGS[0]);
    expect(ENTRY_RADIUS).toBeGreaterThan(ENTRY_RINGS[1]);
  });
});

describe('ringStep', () => {
  it.each([
    [1, 1],
    [2, 1],
    [5, 2],
    [10, 5],
    [30, 10],
    [100, 50],
    [641, 200],
    [1500, 500],
  ])('max %i → step %i', (max, step) => {
    expect(ringStep(max)).toBe(step);
  });

  it('never makes more than three rings', () => {
    for (let max = 1; max <= 5000; max += 1) {
      expect(Math.floor(max / ringStep(max))).toBeLessThanOrEqual(3);
    }
  });
});

describe('parseEgoTalent', () => {
  const known = new Set(['hoshimachi-suisei', 'miko']);

  it('accepts a known id', () => {
    expect(parseEgoTalent('miko', known)).toBe('miko');
    expect(parseEgoTalent(['miko', 'x'], known)).toBe('miko');
  });

  it('treats an absent, empty or unknown id as nobody chosen', () => {
    expect(parseEgoTalent(undefined, known)).toBeNull();
    expect(parseEgoTalent('', known)).toBeNull();
    expect(parseEgoTalent('no-such-talent', known)).toBeNull();
    expect(parseEgoTalent([], known)).toBeNull();
  });
});

describe('the map’s counts', () => {
  // The partners come from the talent page's list (`buildTalentProfile`); the
  // whole-roster graph must say the same about every pair.
  it('agree with the whole-roster graph and the talent page for every talent', () => {
    const { talents, streams } = HOLOLIVE_DATASET;
    const graph = buildCollaborationGraph(talents, streams);
    const edge = (a: string, b: string) =>
      graph.edges.find(
        (e) => (e.source === a && e.target === b) || (e.source === b && e.target === a),
      )?.weight ?? 0;

    let compared = 0;
    for (const talent of talents) {
      const profile = buildTalentProfile(talent, talents, streams, { collaboratorsLimit: 100 });
      for (const collaborator of profile.collaborators) {
        expect(edge(talent.id, collaborator.talentId)).toBe(collaborator.sessions);
        compared += 1;
      }
      const { partners } = buildEgoMap(profile.collaborators);
      expect(partners.map((p) => p.talentId)).toEqual(
        profile.collaborators.slice(0, EGO_PARTNER_LIMIT).map((c) => c.talentId),
      );
    }
    expect(compared).toBeGreaterThan(0);
  });
});

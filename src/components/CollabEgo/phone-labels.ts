import { EGO_BOX, EGO_CENTRE } from '@/domain/collab/ego-map';

/**
 * Where each partner's name goes on a phone's map (#422).
 *
 * The name sits centred above or below its アバター, away from the middle. When
 * partners have nearly equal counts they all sit on one ring, and on the
 * narrowest phone a centred name can reach over the next アバター. Such a name is
 * slid sideways, away from that アバター, just far enough; a name that is clear
 * stays centred, so the map looks the same wherever nothing collides.
 *
 * The check is done once, in the map's units, for the narrowest phone
 * ({@link NARROWEST_MAP_PX}): there a name is widest compared with the map. Each
 * name's box is checked from the アバター's edge, gap included, so on a wider phone
 * — where the name, its line and the 2px gap are all smaller in map units — the
 * real box lies inside the checked one (sideways it shrinks towards the same
 * anchor), and a placement that is clear at 320px is clear there too. From `sm` up the names stay centred:
 * the map is larger and the アバター smaller compared with it (`CollabEgo.tsx`).
 */

/** The map's width on a 320px phone: the page's 20px gutters on each side. */
export const NARROWEST_MAP_PX = 280;
/** A partner's アバター on a phone, per unit of `size` (`w-[calc(var(--s)*0.13%)]`). */
export const PHONE_AVATAR_SCALE = 1.3;
/** The one in the middle on a phone (`w-[19%]`). */
const PHONE_CENTRE_SHARE = 0.19;
/** The name's font size, line height and gap from the アバター on a phone. */
const NAME_PX = 10;
const NAME_LINE_PX = 13;
const NAME_GAP_PX = 2;
/** Names are cut at this many em (`max-w-[6em] truncate`). */
const NAME_MAX_EM = 6;

/** How far a name may slide, as a share of its own width: 0.5 puts its edge at the アバター's centre. */
const SHIFTS = [0, 0.1, 0.2, 0.3, 0.4, 0.5] as const;

export interface PhoneLabelInput {
  x: number;
  y: number;
  size: number;
  name: string;
}

export interface PhoneLabel {
  side: 'above' | 'below';
  /**
   * How far the name slides from centred, as a share of its own width: positive to
   * the right, negative to the left. 0 for a name that is clear where it is.
   */
  shift: number;
}

interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

const units = (px: number) => (px / NARROWEST_MAP_PX) * EGO_BOX;

const overlapArea = (a: Box, b: Box): number =>
  Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) *
  Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));

/** Full-width characters (kana, kanji, 「・」, full-width forms): 1em. */
const FULL_WIDTH = /[\u3000-\u9fff\uff00-\uffef]/u;
/** The widest Latin letters, about 0.92–0.94em in the site's font. */
const WIDEST = /[MWmw]/;
/** Capitals and digits, up to about 0.74em. */
const WIDE = /[A-Z0-9]/;

/**
 * About how wide a name is, in em, never less than it is: a full-width character is
 * 1, M and W 0.95, other capitals and digits 0.75, anything else 0.62 (lower-case
 * letters are up to about 0.61em). Too wide only moves a name that was clear; too
 * narrow could leave one touching a neighbour. Cut at {@link NAME_MAX_EM}, as the
 * name is.
 */
export function nameEm(name: string): number {
  let em = 0;
  for (const char of name) {
    em += FULL_WIDTH.test(char) ? 1 : WIDEST.test(char) ? 0.95 : WIDE.test(char) ? 0.75 : 0.62;
  }
  return Math.min(em, NAME_MAX_EM);
}

const square = (x: number, y: number, width: number): Box => ({
  left: x - width / 2,
  right: x + width / 2,
  top: y - width / 2,
  bottom: y + width / 2,
});

/** Away from the middle: above in the upper half, below in the lower half. */
export const labelSide = (y: number): PhoneLabel['side'] => (y < EGO_CENTRE ? 'above' : 'below');

/**
 * Each partner's name on a phone, in the order given. A name keeps its side; it
 * slides outward first (to the right on the right half), then the other way,
 * taking the first place where it covers no アバター and no name placed before
 * it. With no such place, the one that covers least.
 */
export function placePhoneLabels(partners: readonly PhoneLabelInput[]): PhoneLabel[] {
  const avatars: Box[] = [
    square(EGO_CENTRE, EGO_CENTRE, EGO_BOX * PHONE_CENTRE_SHARE),
    ...partners.map((p) => square(p.x, p.y, p.size * PHONE_AVATAR_SCALE)),
  ];
  const placed: Box[] = [];
  const height = units(NAME_LINE_PX);
  const gap = units(NAME_GAP_PX);

  return partners.map((p, index) => {
    const side = labelSide(p.y);
    const width = units(nameEm(p.name) * NAME_PX);
    const half = (p.size * PHONE_AVATAR_SCALE) / 2;
    // From the アバター's edge: the gap shrinks on a wider phone, moving the name in.
    const reach = gap + height;
    const top = side === 'above' ? p.y - half - reach : p.y + half;
    const outward = p.x >= EGO_CENTRE ? 1 : -1;
    const others = avatars.filter((_, i) => i !== index + 1);
    const boxAt = (shift: number): Box => {
      const left = p.x - width / 2 + shift * width;
      return { left, right: left + width, top, bottom: top + reach };
    };
    const cost = (box: Box): number =>
      [...others, ...placed].reduce((sum, other) => sum + overlapArea(box, other), 0) +
      // Past the map's edges the name is cut off.
      (box.left < 0 || box.right > EGO_BOX ? width * height : 0);

    let best = { shift: 0, cost: Number.POSITIVE_INFINITY, box: boxAt(0) };
    for (const direction of [outward, -outward]) {
      for (const step of SHIFTS) {
        const shift = step === 0 ? 0 : step * direction;
        const box = boxAt(shift);
        const c = cost(box);
        if (c < best.cost) best = { shift, cost: c, box };
        if (c === 0) break;
      }
      if (best.cost === 0) break;
    }
    placed.push(best.box);
    return { side, shift: best.shift };
  });
}

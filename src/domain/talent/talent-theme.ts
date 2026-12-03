/**
 * Turns a talent's colour into their page's colours.
 *
 * The background is a dark mix of the site navy and the talent's hue. The accent
 * is their own colour, made lighter only as far as text needs. Hue is kept and
 * chroma drops only when a colour can't be shown on screen, so it stays theirs.
 *
 * Works in OKLab, where equal steps in lightness look equal for every hue.
 */

/** OKLab lightness, a, b. */
type Lab = readonly [number, number, number];
type Rgb = readonly [number, number, number];

export interface TalentTheme {
  /** Page background. */
  base: string;
  accent: string;
  /** Text on the accent colour. */
  onAccent: string;
  muted: string;
}

const NAVY = '#0b1226';
const MUTED = '#e3e8f3';
/**
 * On the plain background. Text needs 4.5:1, and this leaves enough for artwork
 * behind a card: `Backdrop.test.tsx` checks the accent there.
 */
const ACCENT_CONTRAST = 6.1;
const MAX_LIGHTNESS = 0.98;

/**
 * The lightest the site's `Backdrop` can be behind text: a pure white picture.
 * `Backdrop.test.tsx` checks it.
 */
export const LIGHTEST_BACKDROP = '#334675';
const TEXT_CONTRAST = 4.5;

const HEX = /^#[0-9a-f]{6}$/i;

const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const fromLinear = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);

const linearOf = (hex: string): Rgb => {
  const channel = (at: number) => toLinear(Number.parseInt(hex.slice(at, at + 2), 16) / 255);
  return [channel(1), channel(3), channel(5)];
};

const labOf = (hex: string): Lab => {
  const [r, g, b] = linearOf(hex);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459811 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
};

const linearFromLab = ([L, a, b]: Lab): Rgb => {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
};

/** The nearest colour a screen can show, reducing chroma in small steps. */
const hexOf = ([L, a, b]: Lab): string => {
  for (let step = 50; step >= 0; step -= 1) {
    const chroma = step / 50;
    const rgb = linearFromLab([L, a * chroma, b * chroma]);
    if (rgb.every((v) => v >= -0.0005 && v <= 1.0005)) {
      return `#${rgb
        .map((v) =>
          Math.round(255 * fromLinear(Math.min(1, Math.max(0, v))))
            .toString(16)
            .padStart(2, '0'),
        )
        .join('')}`;
    }
  }
  return '#ffffff';
};

const luminance = (hex: string) => {
  const [r, g, b] = linearOf(hex);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** WCAG contrast ratio of two `#rrggbb` colours. */
export function contrastRatio(one: string, other: string): number {
  const [hi, lo] = [luminance(one), luminance(other)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** The colour, made lighter only until it has this contrast with the background. */
function lightenUntil(color: string, background: string, contrast: number): string {
  const [start, a, b] = labOf(color);
  let lightness = start;
  let result = color.toLowerCase();
  while (contrastRatio(result, background) < contrast && lightness < MAX_LIGHTNESS) {
    lightness += 0.01;
    result = hexOf([lightness, a, b]);
  }
  return result;
}

/**
 * A talent's colour for their name on a page in the site's colours. It can be read
 * on the plain page and anywhere on the backdrop. Null when it isn't `#rrggbb`.
 */
export function talentNameColor(color: string): string | null {
  return HEX.test(color) ? lightenUntil(color, LIGHTEST_BACKDROP, TEXT_CONTRAST) : null;
}

/** Null when the colour isn't `#rrggbb`, so the page keeps the site's colours. */
export function talentTheme(color: string): TalentTheme | null {
  if (!HEX.test(color)) return null;
  const own = labOf(color);
  const navy = labOf(NAVY);
  const base = hexOf([
    (navy[0] + 0.36) / 2,
    (navy[1] + own[1] * 0.55) / 2,
    (navy[2] + own[2] * 0.55) / 2,
  ]);
  const accent = lightenUntil(color, base, ACCENT_CONTRAST);
  return { base, accent, onAccent: NAVY, muted: MUTED };
}

/**
 * The colours of a page about two talents (#400): the background runs from the first
 * one's page colour to the second's, and each has their own accent for their name.
 */
export interface PairTheme {
  /** The page's colours: the first one's, with `base` the start of the gradient. */
  page: TalentTheme;
  /** Where the background starts (top left) and ends (bottom right). */
  from: string;
  to: string;
  /** Their names. Each can be read anywhere on the gradient. */
  firstAccent: string;
  secondAccent: string;
}

/** The gradient's colours, mixed in OKLab as the page draws it, at `steps + 1` points. */
export function pairGradientStops(from: string, to: string, steps = 10): string[] {
  const a = labOf(from);
  const b = labOf(to);
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps;
    return hexOf([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);
  });
}

/** The colour, made lighter only until it has this contrast with every background. */
function lightenUntilAll(color: string, backgrounds: readonly string[], contrast: number): string {
  const [start, a, b] = labOf(color);
  let lightness = start;
  let result = color.toLowerCase();
  const lowest = () => Math.min(...backgrounds.map((bg) => contrastRatio(result, bg)));
  while (lowest() < contrast && lightness < MAX_LIGHTNESS) {
    lightness += 0.01;
    result = hexOf([lightness, a, b]);
  }
  return result;
}

/**
 * Each name's colour on a page about two talents: from `pairTheme` when both colours
 * work, else each one on its own (`talentNameColor`). Null is the site's text colour.
 */
export function pairNameColors(
  theme: PairTheme | null,
  firstColor: string,
  secondColor: string,
): { first: string | null; second: string | null } {
  if (theme) return { first: theme.firstAccent, second: theme.secondAccent };
  return { first: talentNameColor(firstColor), second: talentNameColor(secondColor) };
}

/** Null when either colour isn't `#rrggbb`, so the page keeps the site's colours. */
export function pairTheme(firstColor: string, secondColor: string): PairTheme | null {
  const first = talentTheme(firstColor);
  const second = talentTheme(secondColor);
  if (!first || !second) return null;
  const stops = pairGradientStops(first.base, second.base);
  const firstAccent = lightenUntilAll(firstColor, stops, ACCENT_CONTRAST);
  const secondAccent = lightenUntilAll(secondColor, stops, ACCENT_CONTRAST);
  return {
    page: { ...first, accent: firstAccent },
    from: first.base,
    to: second.base,
    firstAccent,
    secondAccent,
  };
}

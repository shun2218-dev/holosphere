import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

/**
 * The font the default share card is drawn in (#439): "HoloSphere Card Sans", which
 * is IBM Plex Sans JP (the site's face) subset to the card's own characters and
 * renamed, since the OFL reserves the name "Plex" for the unmodified font. Nothing is
 * fetched while the card is drawn, so a slow or failed font request can never turn
 * the Japanese card into empty boxes.
 *
 * The files in `src/og/card-fonts/` come from `scripts/brand/build-card-fonts.ts`;
 * `card-fonts.test.ts` checks that they cover every character of the card and carry
 * no reserved name. The font is under the SIL Open Font License 1.1
 * (`src/og/card-fonts/OFL.txt`, `README.md`).
 */

export const CARD_FONT_FAMILY = 'HoloSphere Card Sans';

export const CARD_FONT_WEIGHTS = [300, 400, 500] as const;
export type CardFontWeight = (typeof CARD_FONT_WEIGHTS)[number];

/** The style name of each weight, as written in the font's `name` table. */
export const CARD_FONT_STYLES: Record<CardFontWeight, string> = {
  300: 'Light',
  400: 'Regular',
  500: 'Medium',
};

export const CARD_FONT_FILES: Record<CardFontWeight, string> = {
  300: 'HoloSphereCardSans-Light.ttf',
  400: 'HoloSphereCardSans-Regular.ttf',
  500: 'HoloSphereCardSans-Medium.ttf',
};

/** Where the files are, from the project root (as Next's image docs read fonts). */
export const CARD_FONT_DIR = join('src', 'og', 'card-fonts');

/**
 * The three weights, ready for `ImageResponse`'s `fonts`. Each path is written out
 * in full so the deploy's file tracing sees and ships the font files.
 */
export async function loadCardFonts() {
  const [light, regular, medium] = await Promise.all([
    readFile(join(process.cwd(), 'src/og/card-fonts/HoloSphereCardSans-Light.ttf')),
    readFile(join(process.cwd(), 'src/og/card-fonts/HoloSphereCardSans-Regular.ttf')),
    readFile(join(process.cwd(), 'src/og/card-fonts/HoloSphereCardSans-Medium.ttf')),
  ]);
  const font = (data: Buffer, weight: CardFontWeight) => ({
    name: CARD_FONT_FAMILY,
    data,
    weight,
    style: 'normal' as const,
  });
  return [font(light, 300), font(regular, 400), font(medium, 500)];
}

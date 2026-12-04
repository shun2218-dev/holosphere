import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

/**
 * The font the default share card is drawn in (#439): IBM Plex Sans JP, the site's
 * face, bundled as subsets that hold only the card's own characters. Nothing is
 * fetched while the card is drawn, so a slow or failed font request can never turn
 * the Japanese card into empty boxes.
 *
 * The files in `src/og/card-fonts/` come from `scripts/brand/build-card-fonts.ts`;
 * `card-fonts.test.ts` checks that they cover every character of the card. The font
 * is under the SIL Open Font License 1.1 (`src/og/card-fonts/OFL.txt`).
 */

export const CARD_FONT_FAMILY = 'IBM Plex Sans JP';

export const CARD_FONT_WEIGHTS = [300, 400, 500] as const;
export type CardFontWeight = (typeof CARD_FONT_WEIGHTS)[number];

export const CARD_FONT_FILES: Record<CardFontWeight, string> = {
  300: 'IBMPlexSansJP-Light.card-subset.ttf',
  400: 'IBMPlexSansJP-Regular.card-subset.ttf',
  500: 'IBMPlexSansJP-Medium.card-subset.ttf',
};

/** Where the files are, from the project root (as Next's image docs read fonts). */
export const CARD_FONT_DIR = join('src', 'og', 'card-fonts');

/**
 * The three weights, ready for `ImageResponse`'s `fonts`. Each path is written out
 * in full so the deploy's file tracing sees and ships the font files.
 */
export async function loadCardFonts() {
  const [light, regular, medium] = await Promise.all([
    readFile(join(process.cwd(), 'src/og/card-fonts/IBMPlexSansJP-Light.card-subset.ttf')),
    readFile(join(process.cwd(), 'src/og/card-fonts/IBMPlexSansJP-Regular.card-subset.ttf')),
    readFile(join(process.cwd(), 'src/og/card-fonts/IBMPlexSansJP-Medium.card-subset.ttf')),
  ]);
  const font = (data: Buffer, weight: CardFontWeight) => ({
    name: CARD_FONT_FAMILY,
    data,
    weight,
    style: 'normal' as const,
  });
  return [font(light, 300), font(regular, 400), font(medium, 500)];
}

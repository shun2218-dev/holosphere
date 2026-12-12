import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

/**
 * The font of the song card (`/api/og/song`) and the milestone card
 * (`/api/og/milestone`): Noto Sans JP, Regular and Bold, shipped whole in
 * `src/og/noto-sans-jp/` (#454).
 *
 * These cards draw text from the URL (a song title, a talent's name), so the font
 * must hold any character a title may have. That rules out the root card's approach
 * (`card-fonts.ts`), which subsets the font to the card's fixed words. Until #454
 * the cards asked Google Fonts for a subset on every request; with `/api/og/` open
 * to crawlers (#441), every crawler hit waited on Google, and a failed fetch drew
 * the Japanese title as empty boxes.
 *
 * Now the cards read their font from disk. The cost is size: about 5.7 MB per
 * weight, 11.4 MB in all, in the repository and in each card's function. Each file
 * covers about 16,700 characters: JIS X 0208 (both kanji levels, kana, Latin, Greek,
 * Cyrillic) except `≒`, and much beyond (`fonts.test.ts` checks this). A character
 * outside the font, such as Hangul, an emoji or that `≒`, falls to `next/og`'s own
 * fallback, which fetches a font for it from Google or jsDelivr at request time
 * (and for `≒` that fetch fails, so it draws as an empty box and logs "Failed to
 * load dynamic font"). That is the library's behaviour, not ours, and only for
 * those characters.
 *
 * The files are loaded once per server instance and the same array is handed back
 * every time: Satori keeps the parsed fonts keyed on that array, so a 5.7 MB font
 * is parsed once, not on every card. The files are unmodified, under the SIL Open
 * Font License 1.1 (`src/og/noto-sans-jp/OFL.txt`, `README.md`);
 * `scripts/brand/fetch-og-fonts.ts` downloads them again.
 */

/** The family every dynamic OG card renders in. Noto Sans JP also covers Latin glyphs. */
export const OG_FONT_FAMILY = 'Noto Sans JP';

export const OG_FONT_WEIGHTS = [400, 700] as const;
export type OgFontWeight = (typeof OG_FONT_WEIGHTS)[number];

export const OG_FONT_FILES: Record<OgFontWeight, string> = {
  400: 'NotoSansJP-Regular.ttf',
  700: 'NotoSansJP-Bold.ttf',
};

/** Where the files are, from the project root. */
export const OG_FONT_DIR = join('src', 'og', 'noto-sans-jp');

export interface LoadedFont {
  name: string;
  data: Buffer;
  weight: OgFontWeight;
  style: 'normal';
}

let loading: Promise<LoadedFont[] | undefined> | null = null;

async function readOgFonts(): Promise<LoadedFont[] | undefined> {
  try {
    // Each path is written out in full so the deploy's file tracing ships the files.
    const [regular, bold] = await Promise.all([
      readFile(join(process.cwd(), 'src/og/noto-sans-jp/NotoSansJP-Regular.ttf')),
      readFile(join(process.cwd(), 'src/og/noto-sans-jp/NotoSansJP-Bold.ttf')),
    ]);
    const font = (data: Buffer, weight: OgFontWeight): LoadedFont => ({
      name: OG_FONT_FAMILY,
      data,
      weight,
      style: 'normal',
    });
    return [font(regular, 400), font(bold, 700)];
  } catch (error) {
    // Never fail a card on its font: draw it in the built-in one, and try again next time.
    console.error('[og/fonts] could not read the card fonts', error);
    loading = null;
    return undefined;
  }
}

/**
 * The Regular and Bold weights, ready for `ImageResponse`'s `fonts`. Returns
 * `undefined` if the files can't be read, so it can be spread straight into the
 * options (which expect `fonts` omitted, not an empty array) and the card still
 * draws.
 */
export function loadOgFonts(): Promise<LoadedFont[] | undefined> {
  loading ??= readOgFonts();
  return loading;
}

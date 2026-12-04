// Bundles the font the default share card is drawn in (#439).
//
//   npx tsx scripts/brand/build-card-fonts.ts
//
// The card's words are fixed (`ROOT_CARD_COPY` in src/og/root-card.tsx), so the
// card needs only the glyphs in them. This asks Google Fonts once, here, for
// IBM Plex Sans JP subset to exactly those characters, in the three weights the
// card uses, and writes them to src/og/card-fonts/. The card then reads those files
// and never fetches a font while it is drawn.
//
// Run it again after changing the card's words; `src/og/card-fonts.test.ts`
// fails until you do. IBM Plex Sans JP is under the SIL Open Font License 1.1;
// its licence is kept beside the fonts (OFL.txt).
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { CARD_FONT_FAMILY, CARD_FONT_FILES, CARD_FONT_WEIGHTS } from '../../src/og/card-fonts';
import { allRootCardText } from '../../src/og/root-card';

const OUT = join(process.cwd(), 'src/og/card-fonts');

async function subset(weight: number, text: string): Promise<ArrayBuffer> {
  const cssUrl = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(
    CARD_FONT_FAMILY,
  )}:wght@${weight}&text=${encodeURIComponent(text)}`;
  // No browser User-Agent, so Google answers with a TrueType URL.
  const css = await (await fetch(cssUrl)).text();
  const url = css.match(/src:\s*url\(([^)]+)\)\s*format\(['"]?truetype['"]?\)/)?.[1];
  if (!url) throw new Error(`No TrueType font for weight ${weight}:\n${css}`);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Font download failed: ${res.status}`);
  return res.arrayBuffer();
}

async function main() {
  const text = allRootCardText();
  await mkdir(OUT, { recursive: true });
  for (const weight of CARD_FONT_WEIGHTS) {
    const data = await subset(weight, text);
    await writeFile(join(OUT, CARD_FONT_FILES[weight]), Buffer.from(data));
    console.log(`${CARD_FONT_FILES[weight]}: ${data.byteLength} bytes`);
  }
}

main();

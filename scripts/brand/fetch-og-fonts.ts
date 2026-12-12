// Downloads the font of the song and milestone cards (#454).
//
//   npx tsx scripts/brand/fetch-og-fonts.ts
//
// These cards draw song titles and talent names from the URL, so they need the
// whole font, not a subset (src/og/fonts.ts says why). This asks Google Fonts once,
// here, for Noto Sans JP Regular and Bold and writes the files unmodified to
// src/og/noto-sans-jp/. The cards read those files and never fetch a font.
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { OG_FONT_DIR, OG_FONT_FAMILY, OG_FONT_FILES, OG_FONT_WEIGHTS } from '../../src/og/fonts';

async function download(weight: number): Promise<ArrayBuffer> {
  const cssUrl = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(
    OG_FONT_FAMILY,
  )}:wght@${weight}`;
  // No browser User-Agent, so Google answers with one whole TrueType file.
  const css = await (await fetch(cssUrl)).text();
  const url = css.match(/src:\s*url\(([^)]+)\)\s*format\(['"]?truetype['"]?\)/)?.[1];
  if (!url) throw new Error(`No TrueType font for weight ${weight}:\n${css}`);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Font download failed: ${res.status}`);
  return res.arrayBuffer();
}

async function main() {
  const out = join(process.cwd(), OG_FONT_DIR);
  await mkdir(out, { recursive: true });
  for (const weight of OG_FONT_WEIGHTS) {
    const data = Buffer.from(await download(weight));
    await writeFile(join(out, OG_FONT_FILES[weight]), data);
    console.log(`${OG_FONT_FILES[weight]}: ${data.byteLength} bytes`);
  }
}

main();

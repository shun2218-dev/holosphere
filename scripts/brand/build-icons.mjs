// Builds the app icons from the hand-drawn SVGs in src/brand/icons (#439).
//
//   node scripts/brand/build-icons.mjs
//
// src/brand/icons/ is the only source. Next serves icons from src/app/, so this
// writes the files there; never edit those copies by hand (src/brand/icons.test.ts
// checks the SVG copy). Writes, for Next's metadata file conventions:
//   src/app/favicon.ico            16px and 32px PNGs in one .ico (for /favicon.ico)
//   src/app/icon.svg               both drawings in one SVG: a media query in it picks
//                                  the 16px one when shown at 24px or smaller (a tab)
//   src/app/apple-icon.png         180px, full bleed (iOS rounds the corners)
// and, for the web manifest (src/app/manifest.ts, #454), into public/:
//   public/icon-192.png            icon-512.svg at 192px, rounded like icon.svg
//   public/icon-512.png            icon-512.svg at 512px
//   public/icon-maskable-512.png   512px, full bleed, the mark inside the safe zone
//                                  (the middle 80% circle) that every mask keeps
//
// The 16px and 32px favicons are drawn on the pixel grid, not scaled down from the
// mark, so each size is rendered at 1:1. Uses Playwright's Chromium (a dev
// dependency) as the rasterizer. Run it again after changing an SVG and commit
// the outputs.
import { copyFile, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { chromium } from '@playwright/test';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const icons = join(root, 'src/brand/icons');
const app = join(root, 'src/app');
const publicDir = join(root, 'public');

/**
 * Render one SVG to a PNG at exactly `size` × `size` CSS pixels, scale 1. The SVG
 * is drawn at `size`, so a large drawing can be rendered smaller.
 */
async function rasterize(page, file, size) {
  const svg = await readFile(join(icons, file), 'utf8');
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(
    `<!doctype html><html><head><style>svg{display:block;width:${size}px;height:${size}px}</style></head><body style="margin:0;background:transparent">${svg}</body></html>`,
  );
  return page.screenshot({ omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } });
}

/** Pack PNG images into one .ico. Each entry stores its PNG as is. */
function ico(images) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type: icon
  header.writeUInt16LE(images.length, 4);
  const entries = [];
  let offset = 6 + 16 * images.length;
  for (const { size, png } of images) {
    const entry = Buffer.alloc(16);
    entry.writeUInt8(size >= 256 ? 0 : size, 0); // width
    entry.writeUInt8(size >= 256 ? 0 : size, 1); // height
    entry.writeUInt8(0, 2); // palette size
    entry.writeUInt8(0, 3); // reserved
    entry.writeUInt16LE(1, 4); // colour planes
    entry.writeUInt16LE(32, 6); // bits per pixel
    entry.writeUInt32LE(png.length, 8);
    entry.writeUInt32LE(offset, 12);
    offset += png.length;
    entries.push(entry);
  }
  return Buffer.concat([header, ...entries, ...images.map(({ png }) => png)]);
}

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ deviceScaleFactor: 1 });
  const png16 = await rasterize(page, 'favicon-16.svg', 16);
  const png32 = await rasterize(page, 'favicon-32.svg', 32);
  const apple = await rasterize(page, 'apple-icon-180.svg', 180);

  await writeFile(
    join(app, 'favicon.ico'),
    ico([
      { size: 16, png: png16 },
      { size: 32, png: png32 },
    ]),
  );
  await copyFile(join(icons, 'icon.svg'), join(app, 'icon.svg'));
  await writeFile(join(app, 'apple-icon.png'), apple);
  console.log('Wrote favicon.ico, icon.svg and apple-icon.png');

  await writeFile(join(publicDir, 'icon-192.png'), await rasterize(page, 'icon-512.svg', 192));
  await writeFile(join(publicDir, 'icon-512.png'), await rasterize(page, 'icon-512.svg', 512));
  await writeFile(
    join(publicDir, 'icon-maskable-512.png'),
    await rasterize(page, 'icon-maskable-512.svg', 512),
  );
  console.log('Wrote public/icon-192.png, icon-512.png and icon-maskable-512.png');
} finally {
  await browser.close();
}

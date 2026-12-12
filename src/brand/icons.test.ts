import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(join(process.cwd(), path));

/**
 * `src/brand/icons/` is the one source of the app icons. Next serves its icons from
 * `src/app/`, so `scripts/brand/build-icons.mjs` writes copies there (#439). Edit
 * the source and run the script; never edit the copies.
 */
describe('app icons', () => {
  it('src/app/icon.svg is the built copy of src/brand/icons/icon.svg', () => {
    expect(read('src/app/icon.svg').equals(read('src/brand/icons/icon.svg'))).toBe(true);
  });

  it('favicon.ico holds the 16px and 32px drawings', () => {
    const ico = read('src/app/favicon.ico');
    expect(ico.readUInt16LE(2)).toBe(1); // an icon file
    expect(ico.readUInt16LE(4)).toBe(2); // two images
    expect([ico.readUInt8(6), ico.readUInt8(22)]).toEqual([16, 32]);
  });

  it('apple-icon.png is 180 × 180', () => {
    const png = read('src/app/apple-icon.png');
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([180, 180]);
  });

  // The web manifest's maskable icon (#454): a mask may cut anything outside the
  // middle 80% circle, so the navy reaches every edge and the mark stays inside.
  it('the maskable icon is full bleed; the other manifest icon is rounded', () => {
    const maskable = read('src/brand/icons/icon-maskable-512.svg').toString('utf8');
    expect(maskable).toContain('<rect width="512" height="512" fill="#0b1226"/>');
    const rounded = read('src/brand/icons/icon-512.svg').toString('utf8');
    expect(rounded).toContain('<rect width="512" height="512" rx="96" fill="#0b1226"/>');
  });
});

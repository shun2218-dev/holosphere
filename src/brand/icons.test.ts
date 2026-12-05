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
});

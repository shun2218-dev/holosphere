import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it, vi } from 'vitest';

import en from '@/i18n/dictionaries/en.json';

import manifest from './manifest';

vi.mock('server-only', () => ({}));

describe('web manifest (#454)', () => {
  it('names the site, opens in the browser at /, in the site navy', async () => {
    const m = await manifest();
    expect(m.name).toBe('HoloSphere');
    expect(m.short_name).toBe('HoloSphere');
    expect(m.description).toBe(en.meta.rootDescription);
    expect(m.display).toBe('browser');
    expect(m.start_url).toBe('/');
    expect(m.theme_color).toBe('#0b1226');
    expect(m.background_color).toBe('#0b1226');
  });

  it('points at icons that exist, at the sizes it says', async () => {
    const { icons = [] } = await manifest();
    expect(icons.map((icon) => [icon.src, icon.sizes, icon.purpose])).toEqual([
      ['/icon-192.png', '192x192', 'any'],
      ['/icon-512.png', '512x512', 'any'],
      ['/icon-maskable-512.png', '512x512', 'maskable'],
    ]);
    for (const icon of icons) {
      const png = readFileSync(join(process.cwd(), 'public', icon.src));
      const size = Number(icon.sizes?.split('x')[0]);
      expect(png.subarray(1, 4).toString('latin1')).toBe('PNG');
      expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([size, size]);
    }
  });
});

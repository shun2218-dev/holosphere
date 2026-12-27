// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest';

import * as fonts from '@/og/fonts';
import { OG_TAGLINE } from '@/og/tagline';

import { GET as milestone } from './milestone/route';
import { GET as song } from './song/route';

const ROUTES = [
  ['milestone', milestone, '?name=さくらみこ&label=いちばん見られた配信&value=120万回'],
  ['song', song, '?title=ビビデバ&videos=52&talents=33&lang=ja'],
] as const;

/** The same cards in English, and a kind that isn't on the list. */
const MORE = [
  ['milestone', milestone, '?name=Sakura Miko&label=Most-viewed stream&value=1.2M views'],
  ['song', song, '?title=BIBBIDIBA&videos=52&talents=33&lang=en'],
  ['milestone', milestone, '?label=Test&kind=__proto__'],
  ['milestone', milestone, '?label=Test&kind=constructor'],
] as const;

afterEach(() => {
  vi.restoreAllMocks();
});

it.each([...ROUTES, ...MORE])('/api/og/%s draws a 1200 × 630 PNG', async (name, GET, query) => {
  const response = await GET(new Request(`https://example.com/api/og/${name}${query}`));
  expect(response.status).toBe(200);
  expect(response.headers.get('content-type')).toBe('image/png');
  expect(response.headers.get('cache-control')).toBe(
    'public, max-age=0, s-maxage=86400, stale-while-revalidate=604800',
  );
  const png = new DataView(await response.arrayBuffer());
  expect([png.getUint32(16), png.getUint32(20)]).toEqual([1200, 630]);
});

it('says it is an unofficial fan site on the Japanese cards (#531)', () => {
  expect(OG_TAGLINE.ja).toBe('ファンが作った非公式サイト');
});

// Only the line at the bottom depends on `lang`, so the pictures differ by it alone.
it('/api/og/milestone draws the line at the bottom in the language of `lang`', async () => {
  const draw = async (lang: string) => {
    const query = `?name=Test&label=Test&value=1${lang}`;
    const response = await milestone(new Request(`https://example.com/api/og/milestone${query}`));
    return Buffer.from(await response.arrayBuffer());
  };
  const [ja, en, none] = [await draw('&lang=ja'), await draw('&lang=en'), await draw('')];
  expect(ja.equals(en)).toBe(false);
  // Addresses shared before `lang` existed.
  expect(none.equals(en)).toBe(true);
});

it.each(ROUTES)('/api/og/%s answers 500 when the card cannot be drawn', async (name, GET) => {
  vi.spyOn(fonts, 'loadOgFonts').mockRejectedValue(new Error('no font'));
  const error = vi.spyOn(console, 'error').mockImplementation(() => {});
  const response = await GET(new Request(`https://example.com/api/og/${name}`));
  expect(response.status).toBe(500);
  expect(response.headers.get('cache-control')).toBe('no-store');
  expect(error).toHaveBeenCalled();
});

// The fonts load, but the drawing itself fails: this used to be a 200 with no picture.
it.each(ROUTES)('/api/og/%s answers 500 when drawing fails halfway', async (name, GET) => {
  vi.spyOn(fonts, 'loadOgFonts').mockResolvedValue([]);
  const error = vi.spyOn(console, 'error').mockImplementation(() => {});
  const response = await GET(new Request(`https://example.com/api/og/${name}`));
  expect(response.status).toBe(500);
  expect(response.headers.get('cache-control')).toBe('no-store');
  expect(error).toHaveBeenCalled();
});

// Drawn in the built-in font, so Japanese text may be empty boxes: not worth keeping.
it.each(ROUTES)('/api/og/%s is not kept when our font is missing', async (name, GET) => {
  vi.spyOn(fonts, 'loadOgFonts').mockResolvedValue(undefined);
  const response = await GET(new Request(`https://example.com/api/og/${name}?title=Test`));
  expect(response.status).toBe(200);
  expect(response.headers.get('cache-control')).toBe('no-store');
});

it.each([
  ['song', song, 'title'],
  ['milestone', milestone, 'name'],
  ['milestone', milestone, 'label'],
  ['milestone', milestone, 'value'],
] as const)('/api/og/%s looks at the characters of its text (%#)', async (name, GET, param) => {
  // The fallback's fetch fails: the card has an empty box, still as a 200.
  vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const response = await GET(new Request(`https://example.com/api/og/${name}?${param}=한국어`));
  expect(response.status).toBe(200);
  expect(response.headers.get('cache-control')).toBe('public, max-age=0, s-maxage=300');
});

it.each(ROUTES)('/api/og/%s passes on what Next throws', async (name, GET) => {
  const signal = Object.assign(new Error('dynamic'), { digest: 'DYNAMIC_SERVER_USAGE' });
  vi.spyOn(fonts, 'loadOgFonts').mockRejectedValue(signal);
  await expect(GET(new Request(`https://example.com/api/og/${name}`))).rejects.toBe(signal);
});

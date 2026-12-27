// @vitest-environment node
import { expect, it } from 'vitest';

import { loadOgFonts } from './fonts';
import { SHARE_CARD_CACHE_CONTROL, shareCardResponse } from './share-card';

const cacheOf = async (text: string, fonts = loadOgFonts()) =>
  (await shareCardResponse(new Response('png'), { fonts: await fonts, text })).headers.get(
    'cache-control',
  );

it.each([
  'ビビデバ',
  'BIBBIDIBA',
  'さくらみこ いちばん見られた配信…',
  '',
])('keeps a card our font can draw for a day (%s)', async (text) => {
  expect(await cacheOf(text)).toBe(SHARE_CARD_CACHE_CONTROL);
});

it.each([
  '한국어',
  'Stellar 🌟',
  '≒',
])('keeps a card that needs another font for five minutes only (%s)', async (text) => {
  expect(await cacheOf(text)).toBe('public, max-age=0, s-maxage=300');
});

it('never keeps a card drawn without our font', async () => {
  expect(await cacheOf('Test', Promise.resolve(undefined))).toBe('no-store');
});

it('refuses an empty picture', async () => {
  const fonts = await loadOgFonts();
  await expect(shareCardResponse(new Response(''), { fonts, text: 'Test' })).rejects.toThrow(
    /empty/,
  );
});

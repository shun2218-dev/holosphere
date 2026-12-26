// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest';

import * as fonts from '@/og/fonts';

import { GET as milestone } from './milestone/route';
import { GET as song } from './song/route';

const ROUTES = [
  ['milestone', milestone, '?name=さくらみこ&label=いちばん見られた配信&value=120万回'],
  ['song', song, '?title=ビビデバ&videos=52&talents=33&lang=ja'],
] as const;

afterEach(() => {
  vi.restoreAllMocks();
});

it.each(ROUTES)('/api/og/%s draws a 1200 × 630 PNG', async (name, GET, query) => {
  const response = await GET(new Request(`https://example.com/api/og/${name}${query}`));
  expect(response.status).toBe(200);
  expect(response.headers.get('content-type')).toBe('image/png');
  const png = new DataView(await response.arrayBuffer());
  expect([png.getUint32(16), png.getUint32(20)]).toEqual([1200, 630]);
});

it.each(ROUTES)('/api/og/%s answers 500 when the card cannot be drawn', async (name, GET) => {
  vi.spyOn(fonts, 'loadOgFonts').mockRejectedValue(new Error('no font'));
  const error = vi.spyOn(console, 'error').mockImplementation(() => {});
  const response = await GET(new Request(`https://example.com/api/og/${name}`));
  expect(response.status).toBe(500);
  expect(error).toHaveBeenCalled();
});

it.each(ROUTES)('/api/og/%s passes on what Next throws', async (name, GET) => {
  const signal = Object.assign(new Error('dynamic'), { digest: 'DYNAMIC_SERVER_USAGE' });
  vi.spyOn(fonts, 'loadOgFonts').mockRejectedValue(signal);
  await expect(GET(new Request(`https://example.com/api/og/${name}`))).rejects.toBe(signal);
});

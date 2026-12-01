// @vitest-environment node
import { renderToReadableStream } from 'react-dom/server.edge';
import { expect, it, vi } from 'vitest';

import { TALENTS } from '@/data/hololive';
import { buildTalentProfile } from '@/domain/talent/talent-profile';

import TalentPage from './page';

vi.mock('server-only', () => ({}));
// No videos: only the top of the page and the "no streams" note are rendered.
vi.mock('@/db/queries', () => ({
  getTalents: async () => TALENTS,
  getTalentPageData: async (talentId: string) => {
    const talent = TALENTS.find(({ id }) => id === talentId);
    return talent ? { profile: buildTalentProfile(talent, TALENTS, []), direction: null } : null;
  },
  getTalentMusic: async () => ({ art: [], top: [], originals: [], songsFilter: null }),
  getTalentRecentStreams: async () => [],
}));

/** The penlight line with normal spaces, or undefined when there is none. */
const penlightOf = async (lang: string, talentId: string) => {
  const html = await renderToReadableStream(
    <TalentPage params={Promise.resolve({ lang, talentId })} searchParams={Promise.resolve({})} />,
  );
  await html.allReady;
  const text = await new Response(html).text();
  expect(text).toContain('data-testid="talent-hero"');
  return /data-testid="talent-penlight"[^>]*>([^<]*)</.exec(text)?.[1].replaceAll('\u00a0', ' ');
};

it.each([
  ['ja', 'irys', '公式ペンライト: ピンク（hololive 7th fes.）'],
  ['en', 'irys', 'Official penlight: Pink (hololive 7th fes.)'],
  ['ja', 'nanashi-mumei', '公式ペンライト: ライトグリーン（hololive 6th fes.）'],
  ['en', 'minato-aqua', 'Official penlight: Light pink (hololive 5th fes.)'],
])('/%s/talents/%s shows the colour with the fes. it is from', async (lang, id, line) => {
  expect(await penlightOf(lang, id)).toBe(line);
});

it.each([
  ['ja', 'kiryu-coco'],
  ['en', 'tsukumo-sana'],
])('/%s/talents/%s has no line, because there is no entry', async (lang, id) => {
  expect(await penlightOf(lang, id)).toBeUndefined();
});

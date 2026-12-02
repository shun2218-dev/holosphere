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

/** The page's HTML, without React's comments between pieces of text. */
const htmlOf = async (lang: string, talentId: string) => {
  const html = await renderToReadableStream(
    <TalentPage params={Promise.resolve({ lang, talentId })} searchParams={Promise.resolve({})} />,
  );
  await html.allReady;
  const text = await new Response(html).text();
  expect(text).toContain('data-testid="talent-hero"');
  return text.replaceAll('<!-- -->', '');
};

/** The penlight line with normal spaces, or undefined when there is none. */
const penlightOf = async (lang: string, talentId: string) => {
  const text = await htmlOf(lang, talentId);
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
  ['ja', 'achichi-mela'],
])('/%s/talents/%s has no line, because there is no entry', async (lang, id) => {
  expect(await penlightOf(lang, id)).toBeUndefined();
});

it.each([
  ['ja', 'achichi-mela', 'アソビ★まわり隊！<br/>2026年9月24日デビュー'],
  ['en', 'hyakuto-kyoko', 'ASOBI★MAWARI-TAI!<br/>Debuted September 25, 2026'],
])("/%s/talents/%s works without videos, with the unit's name in that language", async (lang, id, facts) => {
  expect(await htmlOf(lang, id)).toContain(facts);
});

it.each([
  ['ja', 'achichi-mela', 'Achichi Melaのホスト配信はまだ記録されていません。'],
  ['en', 'hyakuto-kyoko', 'No hosted streams recorded for Hyakuto Kyoko yet.'],
])('/%s/talents/%s only says that there are no streams yet', async (lang, id, note) => {
  // The whole text of its element, so nothing can follow it. The fake query doesn't translate names.
  expect(await htmlOf(lang, id)).toContain(`>${note}<`);
});

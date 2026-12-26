// @vitest-environment node
import { renderToReadableStream } from 'react-dom/server.edge';
import { expect, it, vi } from 'vitest';

import { TALENTS } from '@/data/hololive';
import { LIVES } from '@/data/lives';

import LivesPage, { generateMetadata } from './page';

vi.mock('server-only', () => ({}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/db/queries', () => ({ getTalents: async () => TALENTS }));

/** The page's HTML, without React's comments between pieces of text. */
async function htmlFor(searchParams: Record<string, string> = {}, lang = 'ja') {
  const stream = await renderToReadableStream(
    await LivesPage({
      params: Promise.resolve({ lang }),
      searchParams: Promise.resolve(searchParams),
    }),
  );
  await stream.allReady;
  return (await new Response(stream).text()).replaceAll('<!-- -->', '');
}

const slugsIn = (html: string) =>
  [...html.matchAll(/data-testid="live-([a-z0-9-]+)"/g)]
    .map(([, slug]) => slug)
    .filter((slug) => LIVES.some((live) => live.slug === slug));

it('lists every live, newest first', async () => {
  const slugs = slugsIn(await htmlFor());
  expect(slugs).toHaveLength(LIVES.length);
  expect(slugs.at(-1)).toBe('the-shitest-start');
});

it('shows one person’s solo lives, with their name in the field', async () => {
  const html = await htmlFor({ talent: 'watame', kind: 'solo' });
  // Two of their own, and one they were a guest at.
  expect(slugsIn(html)).toEqual([
    'watame-night-fever-tokyo-garden-theater',
    'new-underworld-order',
    'watame-night-fever-zepp-tokyo',
  ]);
  expect(html).toContain('角巻わためが出演した公演');
});

it('says so when nothing matches, and offers the whole list', async () => {
  const html = await htmlFor({ talent: 'himemori-luna', kind: 'solo' });
  expect(slugsIn(html)).toEqual([]);
  expect(html).toContain('data-testid="lives-empty"');
});

it('ignores a talent it does not have, and reads a search sent before hydration', async () => {
  expect(slugsIn(await htmlFor({ talent: 'nobody' }))).toHaveLength(LIVES.length);
  expect(await htmlFor({ q: 'わため' })).toContain('data-testid="live-performer-watame"');
});

it('has one canonical for every filter', async () => {
  const metadata = await generateMetadata({
    params: Promise.resolve({ lang: 'en' }),
    searchParams: Promise.resolve({ kind: 'solo' }),
  });
  expect(metadata.alternates?.canonical).toMatch(/\/en\/lives$/);
});

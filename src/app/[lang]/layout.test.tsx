import { renderToReadableStream } from 'react-dom/server.edge';
import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('next/font/google', () => ({ IBM_Plex_Sans_JP: () => ({ variable: 'font-plex' }) }));
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('notFound');
  },
  usePathname: () => '/ja/talents/pekora',
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
}));
vi.mock('../globals.css', () => ({}));

import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';

import RootLayout from './layout';

async function htmlOf(lang: 'ja' | 'en') {
  const element = await RootLayout({
    children: <main>page</main>,
    params: Promise.resolve({ lang }),
  });
  // The same limit as the site's (scripts/patch-next-chunk-size.mjs). React's own is
  // 12,800 bytes, past which it moves what is under a Suspense out of its place.
  const stream = await renderToReadableStream(element, { progressiveChunkSize: 1024 * 1024 });
  await stream.allReady;
  return new Response(stream).text();
}

/** The footer's text, from the server's HTML. */
const footerOf = (html: string) =>
  html.match(/<footer data-testid="site-footer"[\s\S]*?<\/footer>/)?.[0] ?? '';

describe('the root layout (#445)', () => {
  it('says the site is unofficial in the server HTML, in the footer after the page', async () => {
    const html = await htmlOf('ja');
    const footer = footerOf(html);
    expect(footer).toContain(ja.meta.siteDisclaimer);
    expect(html.indexOf('<main>page</main>')).toBeLessThan(html.indexOf(footer));
  });

  it('says it in English too', async () => {
    expect(footerOf(await htmlOf('en'))).toContain(en.meta.siteDisclaimer);
  });

  it('links the footer to every section, for anyone without JavaScript (#636)', async () => {
    const footer = footerOf(await htmlOf('ja'));
    for (const path of ['music', 'talents', 'lives', 'tags']) {
      expect(footer).toContain(`href="/ja/${path}"`);
    }
    // In English, with the Japanese word for screen readers (#650).
    expect(footer).toContain('<span lang="en">Tags</span> <span class="sr-only">タグ</span>');
  });

  it('links the footer’s language switch to the same page in the other language', async () => {
    const footer = footerOf(await htmlOf('ja'));
    expect(footer).toContain('href="/en/talents/pekora"');
    expect(footer).not.toContain('href="/ja/talents/pekora"');
  });
});

import { renderToReadableStream } from 'react-dom/server.edge';
import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('next/font/google', () => ({ IBM_Plex_Sans_JP: () => ({ variable: 'font-plex' }) }));
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('notFound');
  },
  usePathname: () => '/ja/talents/pekora',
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
  const stream = await renderToReadableStream(element);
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

  it('links the footer’s language switch to the same page in the other language', async () => {
    const footer = footerOf(await htmlOf('ja'));
    expect(footer).toContain('href="/en/talents/pekora"');
    expect(footer).toContain('href="/ja/talents/pekora"');
  });
});

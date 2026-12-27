import { buildCustomRoute } from 'next/dist/lib/build-custom-route';
import { describe, expect, it } from 'vitest';

import { RESPONSE_HEADERS } from './response-headers';

/** The rules as Next writes them for the server and for Vercel. */
const rules = RESPONSE_HEADERS.map((rule) => ({
  regex: new RegExp(buildCustomRoute('header', rule).regex),
  framing: rule.headers.find(({ key }) => key === 'X-Frame-Options')?.value,
}));

const framingOf = (path: string) =>
  rules.filter(({ regex }) => regex.test(path)).map(({ framing }) => framing);

describe('RESPONSE_HEADERS', () => {
  it.each([
    '/',
    '/ja',
    '/ja/',
    '/en/music/songs/abc',
    '/icon.svg',
    '/_next/static/chunks/a.js',
    '/api/og/song',
    '/ja/storybook',
    '/ja/storybook/index.html',
    '/storybookx',
    '/storybookx/index.html',
    '/storybook.html',
    '/storybook-static',
    '/storyboo',
  ])('one rule matches %s, and it may not be framed', (path) => {
    expect(framingOf(path)).toEqual(['DENY']);
  });

  it.each([
    '/storybook',
    '/storybook/',
    '/storybook/index.html',
    '/storybook/assets/a.js',
    '/storybook/storybook',
  ])('one rule matches %s, and the site itself may frame it', (path) => {
    expect(framingOf(path)).toEqual(['SAMEORIGIN']);
  });

  it('both rules set the same headers', () => {
    const [general, storybook] = RESPONSE_HEADERS.map(({ headers }) => headers.map((h) => h.key));
    expect(storybook).toEqual(general);
  });
});

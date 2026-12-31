import { expect, it } from 'vitest';

import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';

import { pageTrail } from './page-trail';

it('starts at home, in the page’s language', () => {
  const list = { name: 'ライブ', path: '/ja/lives' };
  expect(pageTrail('ja', ja, list)).toEqual([{ name: 'ホーム', path: '/ja' }, list]);
  expect(pageTrail('en', en)).toEqual([{ name: 'Home', path: '/en' }]);
});

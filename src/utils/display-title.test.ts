import { describe, expect, it } from 'vitest';

import { displayTitleClass } from './display-title';

describe('displayTitleClass', () => {
  it('steps down as names get longer', () => {
    expect(displayTitleClass('ビビデバ')).toContain('text-[64px]');
    expect(displayTitleClass('強風オールバック')).toContain('text-[44px]');
    expect(displayTitleClass('ネリッサ・レイヴンクロフト')).toContain('text-[34px]');
    expect(displayTitleClass('あ'.repeat(30))).toContain('text-[26px]');
  });

  it('counts half-width characters as narrower', () => {
    expect(displayTitleClass('IRIS OUT')).toContain('text-[64px]');
  });
});

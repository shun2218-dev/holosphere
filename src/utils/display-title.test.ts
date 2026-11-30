import { describe, expect, it } from 'vitest';

import { displayTitleClass } from './display-title';

describe('displayTitleClass', () => {
  it('steps down as names get longer', () => {
    expect(displayTitleClass('ビビデバ')).toContain('text-[64px]');
    expect(displayTitleClass('強風オールバック')).toContain('text-[44px]');
    expect(displayTitleClass('ネリッサ・レイヴンクロフト')).toContain('text-[34px]');
    expect(displayTitleClass('あ'.repeat(30))).toContain('text-[26px]');
  });

  it('sets a short talent name or tag slightly smaller on phones', () => {
    expect(displayTitleClass('Minecraft', 'tag')).toContain('text-[60px] md:text-[104px]');
    expect(displayTitleClass('さくらみこ', 'talent')).toContain('text-[60px] md:text-[104px]');
    expect(displayTitleClass('宝鐘マリン子', 'talent')).toBe(displayTitleClass('宝鐘マリン子'));
  });

  it('counts half-width characters as narrower', () => {
    expect(displayTitleClass('IRIS OUT')).toContain('text-[64px]');
  });
});

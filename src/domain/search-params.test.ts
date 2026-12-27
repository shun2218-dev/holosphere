import { describe, expect, it } from 'vitest';

import { first, rawSearchParamsOf } from './search-params';

describe('rawSearchParamsOf', () => {
  it('keeps a repeated param as a list, so `first` picks its first value', () => {
    const raw = rawSearchParamsOf(new URLSearchParams('type=cover&type=original&q=a&tab=shorts'));
    expect(raw).toEqual({ type: ['cover', 'original'], q: 'a', tab: 'shorts' });
    expect(first(raw.type)).toBe('cover');
    // `Object.fromEntries` would have kept the last one.
    expect(Object.fromEntries(new URLSearchParams('type=cover&type=original')).type).toBe(
      'original',
    );
  });

  it('keeps every name as an own key', () => {
    const raw = rawSearchParamsOf(new URLSearchParams('__proto__=a&__proto__=b&q=c'));
    expect(Object.keys(raw)).toEqual(['__proto__', 'q']);
    expect(Object.getPrototypeOf(raw)).toBe(Object.prototype);
  });

  it('an empty query is an empty record', () => {
    expect(rawSearchParamsOf(new URLSearchParams(''))).toEqual({});
  });
});

import { describe, expect, it } from 'vitest';

import { fillAround, fillTemplate } from './template';

describe('fillTemplate', () => {
  it('substitutes named tokens', () => {
    expect(fillTemplate('Hi {name}', { name: 'Fubuki' })).toBe('Hi Fubuki');
  });

  it('coerces numeric values to strings', () => {
    expect(fillTemplate('{count} streams', { count: 12 })).toBe('12 streams');
  });

  it('replaces repeated and multiple tokens', () => {
    expect(fillTemplate('{a} and {b} and {a}', { a: 'x', b: 'y' })).toBe('x and y and x');
  });

  it('resolves unknown tokens to an empty string', () => {
    expect(fillTemplate('Hi {missing}!', {})).toBe('Hi !');
  });
});

describe('fillAround', () => {
  it('fills the text on each side of the token', () => {
    expect(fillAround('{a}と{b}は {count}本。', 'count', { a: 'JP', b: 'EN' })).toEqual([
      'JPとENは ',
      '本。',
    ]);
  });

  it('puts everything before when the token is missing', () => {
    expect(fillAround('{a} only', 'count', { a: 'x' })).toEqual(['x only', '']);
  });
});

import { describe, expect, it } from 'vitest';

import { formatMinutes } from './format';

describe('formatMinutes', () => {
  it('renders sub-hour durations as minutes', () => {
    expect(formatMinutes(0)).toBe('0m');
    expect(formatMinutes(45)).toBe('45m');
  });

  it('renders whole hours without a minutes part', () => {
    expect(formatMinutes(60)).toBe('1h');
    expect(formatMinutes(120)).toBe('2h');
  });

  it('renders hours and minutes together', () => {
    expect(formatMinutes(90)).toBe('1h 30m');
    expect(formatMinutes(125)).toBe('2h 5m');
  });
});

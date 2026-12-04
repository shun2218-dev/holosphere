import { describe, expect, it } from 'vitest';

import { japanYear } from './japan-year';

describe('japanYear', () => {
  it('moves to the next year at midnight in Japan, 15:00 UTC', () => {
    expect(japanYear(Date.parse('2024-12-31T14:59:59Z'))).toBe(2024);
    expect(japanYear(Date.parse('2024-12-31T15:00:00Z'))).toBe(2025);
    expect(japanYear(Date.parse('2024-12-31T16:00:00Z'))).toBe(2025);
  });

  it('is NaN for an unreadable time', () => {
    expect(japanYear(Date.parse('not a date'))).toBeNaN();
  });
});

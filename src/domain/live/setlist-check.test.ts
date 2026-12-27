import { describe, expect, it } from 'vitest';

import { checkProblems, daysSince } from './setlist-check';

const live = { endDate: '2026-11-07' };
const sources = [{ kind: 'official', url: 'https://hololive.hololivepro.com/events/x/' }] as const;
const today = '2026-12-31';

describe('daysSince', () => {
  it('counts from the last day, across months', () => {
    expect(daysSince(live, '2026-11-07')).toBe(0);
    expect(daysSince(live, '2026-12-11')).toBe(34);
    expect(daysSince(live, '2026-12-12')).toBe(35);
  });
});

describe('checkProblems', () => {
  it('allows a check from 35 days after the last day, not from 34', () => {
    expect(checkProblems(live, { checkedOn: '2026-12-12', sources }, today)).toEqual([]);
    expect(checkProblems(live, { checkedOn: '2026-12-11', sources }, today)).toEqual([
      'checked less than 35 days after the last day',
    ]);
  });

  it('needs a page that was looked at', () => {
    expect(checkProblems(live, { checkedOn: '2026-12-12', sources: [] }, today)).toEqual([
      'no page was looked at',
    ]);
  });

  it.each([
    'http://example.com/',
    'https://',
    'example.com',
    '',
  ])('needs an https address for each page, not "%s"', (url) => {
    const pages = [...sources, { kind: 'press', url }] as const;
    const check = { checkedOn: '2026-12-12', sources: pages };
    expect(checkProblems(live, check, today)).toEqual(['a page is not an https address']);
  });

  it.each(['', '2026-12', '2026-13-01', '2027-02-30'])('needs a real date, not "%s"', (day) => {
    expect(checkProblems(live, { checkedOn: day, sources }, today)).toEqual([
      'checkedOn is not a date',
    ]);
  });

  it('is not for a check that has not happened', () => {
    expect(checkProblems(live, { checkedOn: '2027-01-01', sources }, today)).toEqual([
      'checkedOn is in the future',
    ]);
  });
});

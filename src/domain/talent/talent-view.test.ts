import { describe, expect, it } from 'vitest';

import { DEFAULT_TALENT_VIEW, parseTalentView, talentViewHref } from './talent-view';

describe('parseTalentView', () => {
  it('recognizes each presentation', () => {
    expect(parseTalentView('collab')).toBe('collab');
    expect(parseTalentView('activity')).toBe('activity');
    expect(parseTalentView('roster')).toBe('roster');
  });

  it('falls back to the roster when absent', () => {
    expect(parseTalentView(undefined)).toBe(DEFAULT_TALENT_VIEW);
  });

  it('falls back rather than 404ing on a typo in a shared link', () => {
    expect(parseTalentView('activty')).toBe('roster');
  });

  it('keeps the first value of a repeated param, like URLSearchParams.get', () => {
    expect(parseTalentView(['collab', 'activity'])).toBe('collab');
  });
});

describe('talentViewHref', () => {
  it('serializes the default to the BARE collection path', () => {
    expect(talentViewHref('ja', 'roster')).toBe('/ja/talents');
  });

  it('names the non-default presentations', () => {
    expect(talentViewHref('en', 'collab')).toBe('/en/talents?view=collab');
    expect(talentViewHref('en', 'activity')).toBe('/en/talents?view=activity');
  });

  it('round-trips through the parser', () => {
    for (const view of ['roster', 'collab', 'activity'] as const) {
      const href = talentViewHref('en', view);
      const value = new URL(href, 'https://x.test').searchParams.get('view') ?? undefined;
      expect(parseTalentView(value)).toBe(view);
    }
  });
});

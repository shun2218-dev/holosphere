import { describe, expect, it } from 'vitest';

import { TALENTS } from './hololive';
import { TALENT_SLUG_ALIASES, talentAliasRedirects } from './talent-slug-aliases';

const IDS = new Set(TALENTS.map((talent) => talent.id));
/** A name as a URL segment: lower case, no apostrophes, runs of anything else as one hyphen. */
const slugOf = (name: string) =>
  name
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

describe('TALENT_SLUG_ALIASES', () => {
  it('never takes an id someone already has', () => {
    for (const alias of Object.keys(TALENT_SLUG_ALIASES)) expect(IDS.has(alias)).toBe(false);
  });

  it('points every alias at a real id', () => {
    for (const id of Object.values(TALENT_SLUG_ALIASES)) expect(IDS.has(id)).toBe(true);
  });

  it('covers the 16 talents whose id is short', () => {
    expect(new Set(Object.values(TALENT_SLUG_ALIASES)).size).toBe(16);
  });

  it("has every talent's full name whose id is not that name", () => {
    const missing = TALENTS.filter((talent) => slugOf(talent.name) !== talent.id)
      .map((talent) => slugOf(talent.name))
      .filter((slug) => !(slug in TALENT_SLUG_ALIASES));
    expect(missing).toEqual([]);
  });

  it('is the name in the roster, apart from the two added by hand', () => {
    const byHand = new Set(['roboco-san', 'laplus-darknesss']);
    for (const [alias, id] of Object.entries(TALENT_SLUG_ALIASES)) {
      if (byHand.has(alias)) continue;
      const talent = TALENTS.find((entry) => entry.id === id);
      expect(slugOf(talent?.name ?? '')).toBe(alias);
    }
  });

  it('uses only characters that need no escaping in a route pattern', () => {
    for (const alias of Object.keys(TALENT_SLUG_ALIASES)) expect(alias).toMatch(/^[a-z0-9-]+$/);
  });
});

describe('talentAliasRedirects', () => {
  const rules = talentAliasRedirects('en|ja');

  it('sends the talent and the partner on a pair page, permanently', () => {
    expect(rules).toContainEqual({
      source: '/:lang(en|ja)/talents/usada-pekora/:rest*',
      destination: '/:lang/talents/pekora/:rest*',
      permanent: true,
    });
    expect(rules).toContainEqual({
      source: '/:lang(en|ja)/talents/:talentId/with/usada-pekora',
      destination: '/:lang/talents/:talentId/with/pekora',
      permanent: true,
    });
  });

  it('has two rules per alias', () => {
    expect(rules).toHaveLength(Object.keys(TALENT_SLUG_ALIASES).length * 2);
  });
});

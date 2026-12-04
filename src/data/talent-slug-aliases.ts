/**
 * Full-name addresses for the talents whose id is short (#425, item 7). Someone who
 * types or links `/talents/usada-pekora` gets a 308 to `/talents/pekora`, served by
 * `next.config.ts` before anything renders.
 *
 * Hand-checked, not derived: each alias is the name in `src/data/hololive.ts`,
 * lower-cased, with spaces as hyphens. Two are added by hand: `roboco-san` (her
 * name is "Roboco-san", and the roster drops the honorific) and
 * `laplus-darknesss` (the `+` is read "plus"). `talent-slug-aliases.test.ts` checks
 * that no alias is someone's id and that every target is a real id.
 *
 * Kept dependency-free, because `next.config.ts` imports it.
 */
export const TALENT_SLUG_ALIASES: Readonly<Record<string, string>> = {
  'tokino-sora': 'sora',
  'roboco-san': 'roboco',
  'sakura-miko': 'miko',
  'shirakami-fubuki': 'fubuki',
  'ookami-mio': 'mio',
  'inugami-korone': 'korone',
  'usada-pekora': 'pekora',
  'shiranui-flare': 'flare',
  'shirogane-noel': 'noel',
  'houshou-marine': 'marine',
  'amane-kanata': 'kanata',
  'tsunomaki-watame': 'watame',
  'tokoyami-towa': 'towa',
  'yukihana-lamy': 'lamy',
  'shishiro-botan': 'botan',
  'la-darknesss': 'laplus',
  'laplus-darknesss': 'laplus',
};

interface Redirect {
  source: string;
  destination: string;
  permanent: true;
}

/**
 * The `redirects()` entries for the aliases: the talent's own pages
 * (`/talents/{alias}`, `/talents/{alias}/music`, `/talents/{alias}/with/{id}`) and
 * the partner on a pair page (`/talents/{id}/with/{alias}`). Next carries the query
 * string over. A pair with an alias on both sides takes two hops.
 */
export function talentAliasRedirects(localePattern: string): Redirect[] {
  return Object.entries(TALENT_SLUG_ALIASES).flatMap(([alias, id]) => [
    {
      source: `/:lang(${localePattern})/talents/${alias}/:rest*`,
      destination: `/:lang/talents/${id}/:rest*`,
      permanent: true as const,
    },
    {
      source: `/:lang(${localePattern})/talents/:talentId/with/${alias}`,
      destination: `/:lang/talents/:talentId/with/${id}`,
      permanent: true as const,
    },
  ]);
}

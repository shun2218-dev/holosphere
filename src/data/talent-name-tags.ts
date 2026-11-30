import { TALENTS } from './hololive';

/** A tag that isn't a full name in the roster, but always means one talent. */
export interface ReviewedNameTag {
  tag: string;
  /** `talents.id`. */
  talentId: string;
  /** What its streams were, how many, and any other use. */
  evidence: string;
}

/**
 * Short names that mean a talent. A given name can also be a game, song or character,
 * so never add one without checking every stream with the tag. Its page only shows the
 * latest 27, so if it has more, leave it out unless the rest can be checked too. If the
 * tag means both, leave it out of this list. See `docs/UI_SPEC.md` §3.5.
 */
export const REVIEWED_NAME_TAGS: readonly ReviewedNameTag[] = [
  {
    tag: 'Anya',
    talentId: 'anya-melfissa',
    evidence:
      '/ja/tags/Anya on 2026-12-01: 5 streams, all hosted by her. Each title ends with 【Anya】, and none is about another Anya.',
  },
];

/**
 * Full names in the roster that can also mean something else, so a tag with one stays.
 * `Roboco` is one word, and a main character of the manga 僕とロボコ has the same name.
 */
export const AMBIGUOUS_FULL_NAMES: readonly string[] = ['Roboco'];

/** The tags that the list on `/tags` leaves out. */
export const TALENT_NAME_TAGS: readonly string[] = [
  ...TALENTS.flatMap(({ name, nameJp }) => (nameJp ? [name, nameJp] : [name])).filter(
    (name) => !AMBIGUOUS_FULL_NAMES.includes(name),
  ),
  ...REVIEWED_NAME_TAGS.map(({ tag }) => tag),
];

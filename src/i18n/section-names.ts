/**
 * The four main sections in English, as the Japanese site shows them beside its own word
 * (#650): the title of a list page and the menu. The same words as the English site's.
 */
export const SECTION_NAMES = {
  music: 'Music',
  talents: 'Talents',
  lives: 'Lives',
  tags: 'Tags',
} as const;

export type Section = keyof typeof SECTION_NAMES;

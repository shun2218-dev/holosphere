/**
 * Who belongs to a second group (#654). `Talent.generation`, from the database, holds
 * one group: it decides someone's branch, their place in the lists and their one entry in
 * each count. Which groups someone is **in**, for a label or a group's own list, is
 * decided here.
 *
 * Kept apart from the roster file, because Client Components import code that reads this,
 * and the roster would go to the browser with it.
 */
import { GENERATIONS, type GenerationId, type Talent } from '@/domain/types';

/** By talent ID. In the same branch as their `generation`. */
export const SECOND_GROUP: Readonly<Record<string, GenerationId>> = {
  // Gamers' first member, who debuted with the 1st generation. The only one with two
  // groups (the owner, 2026-12-30).
  fubuki: 'gen1',
};

/** Every group a talent is in, in the order of `GENERATIONS`. One for nearly everyone. */
export function groupsOf(talent: Pick<Talent, 'id' | 'generation'>): GenerationId[] {
  const second = Object.hasOwn(SECOND_GROUP, talent.id) ? SECOND_GROUP[talent.id] : undefined;
  if (!second || second === talent.generation) return [talent.generation];
  return GENERATIONS.filter((group) => group === talent.generation || group === second);
}

export function isInGroup(talent: Pick<Talent, 'id' | 'generation'>, group: GenerationId): boolean {
  return groupsOf(talent).includes(group);
}

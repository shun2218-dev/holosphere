/**
 * Locale-aware resolution of a talent's display name.
 *
 * The pure `src/domain` builders copy `talent.name` into every derived structure
 * (`AirtimeEntry.name`, `Celebration.name`, `GraphNode.label`, `Collaborator.name`),
 * so the leanest way to localize the whole UI is to resolve the right name *once*,
 * on the server, before those builders run — see `localizeTalentNames`. The domain
 * layer stays locale-agnostic and no client component has to know about locales.
 *
 * This runs per request in the page (outside any `use cache` scope), so the
 * locale never enters a cache key and the cached dataset read stays shared.
 */
import type { Talent } from '@/domain/types';
import type { Locale } from './config';

/**
 * The display name for `talent` in `locale`: the Japanese name when the locale is
 * `ja` and one is present, otherwise the canonical (English) `name`.
 */
export function localizedTalentName(
  talent: Pick<Talent, 'name' | 'nameJp'>,
  locale: Locale,
): string {
  if (locale === 'ja' && talent.nameJp) return talent.nameJp;
  return talent.name;
}

/**
 * Return the roster with each `name` resolved to the active locale's display name.
 * For `en` the input is returned unchanged (English is already canonical); for
 * `ja`, talents with a `nameJp` get a shallow copy whose `name` is the Japanese
 * rendering. Call this right after the cached dataset read, before the domain
 * builders, so the localized name flows through every derived structure.
 */
export function localizeTalentNames(talents: readonly Talent[], locale: Locale): Talent[] {
  if (locale !== 'ja') return talents as Talent[];
  return talents.map((talent) => (talent.nameJp ? { ...talent, name: talent.nameJp } : talent));
}

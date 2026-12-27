/**
 * Locale-aware resolution of a talent's display name.
 *
 * The pure `src/domain` builders copy `talent.name` into every derived structure
 * (`AirtimeEntry.name`, `Celebration.name`, `GraphNode.label`, `Collaborator.name`),
 * so the leanest way to localize the whole UI is to resolve the right name *once*,
 * on the server, before those builders run — see `localizeTalentNames`. The domain
 * layer stays locale-agnostic and no client component has to know about locales.
 *
 * Pages mostly run it per request (outside any `use cache` scope), so the cached
 * dataset read stays shared across locales. A cached read whose result holds names
 * runs it inside instead and takes the locale as an argument, so the locale is in
 * its key (`getTalentPageData`, the collab view's `getCollabEgo`).
 */
import { SHARED_CHANNEL, videoOwnerIds } from '@/data/shared-channel';
import type { Talent } from '@/domain/types';
import { fillTemplate } from '@/utils/template';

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

/**
 * Who is on a video, by name: 「A・B・C」, or 「A・B・Cほか2人」 with `moreTemplate`
 * (`{names}`, `{count}`). The host first; names not on the roster are left out.
 */
export function videoPeopleNames(
  video: { hostId: string; participantIds: readonly string[] },
  talentsById: ReadonlyMap<string, Pick<Talent, 'name' | 'nameJp'>>,
  locale: Locale,
  moreTemplate: string,
): string {
  const ids = [video.hostId, ...video.participantIds.filter((id) => id !== video.hostId)];
  const names = ids.flatMap((id) => {
    const talent = talentsById.get(id);
    return talent ? [localizedTalentName(talent, locale)] : [];
  });
  const join = locale === 'ja' ? '・' : ', ';
  const shown = names.slice(0, 3).join(join);
  return names.length > 3
    ? fillTemplate(moreTemplate, { names: shown, count: names.length - 3 })
    : shown;
}

/**
 * Whose video it is, for a sentence: the host, or 「フワワ・アビスガードとモココ・アビスガード」
 * for a video of both owners of a shared channel (#532).
 */
export function videoOwnerNames(
  video: { hostId: string; participantIds: readonly string[] },
  nameOf: (talentId: string) => string,
  locale: Locale,
): string {
  const names = videoOwnerIds(video).map(nameOf);
  // Japanese `ListFormat` would join them with 「、」, which reads as a list.
  return locale === 'ja' ? names.join('と') : new Intl.ListFormat(locale).format(names);
}

/**
 * A note about the shared channel with both owners' names in (`{first}`, `{second}`),
 * or null when one of them isn't among `talents`. On the page of one of them (`onPageOf`),
 * `{other}` is the other one's name.
 */
export function sharedChannelNote(
  template: string,
  talents: readonly Pick<Talent, 'id' | 'name' | 'nameJp'>[],
  locale: Locale,
  onPageOf?: string,
): string | null {
  const [first, second] = SHARED_CHANNEL.owners.map((id) =>
    talents.find((talent) => talent.id === id),
  );
  if (!first || !second) return null;
  return fillTemplate(template, {
    first: localizedTalentName(first, locale),
    second: localizedTalentName(second, locale),
    ...(onPageOf
      ? { other: localizedTalentName(onPageOf === first.id ? second : first, locale) }
      : {}),
  });
}

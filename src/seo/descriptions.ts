import type { Locale } from '@/i18n/config';
import type { Dictionary } from '@/i18n/types';
import { fillTemplate } from '@/utils/template';

/**
 * A talent's music page description, with the cover and original counts its header
 * shows: a singular for one, and its own sentence when there are neither.
 */
export function talentMusicDescription(
  meta: Dictionary['meta'],
  name: string,
  { covers, originals }: { covers: number; originals: number },
  locale: Locale,
): string {
  if (covers + originals === 0) return fillTemplate(meta.talentMusicDescriptionNone, { name });
  const number = new Intl.NumberFormat(locale);
  const count = (value: number, one: string, other: string) =>
    value === 1 ? one : fillTemplate(other, { count: number.format(value) });
  return fillTemplate(meta.talentMusicDescription, {
    name,
    covers: count(covers, meta.talentMusicCoversOne, meta.talentMusicCoversOther),
    originals: count(originals, meta.talentMusicOriginalsOne, meta.talentMusicOriginalsOther),
  });
}

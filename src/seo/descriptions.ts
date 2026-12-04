import type { Locale } from '@/i18n/config';
import type { Dictionary } from '@/i18n/types';
import { fillTemplate } from '@/utils/template';

/**
 * A talent's music page description, with the cover and original counts its header
 * shows: a singular for one, and a kind they have none of left out. With neither,
 * it says so, and counts their other music videos (`others`: Shorts, 歌枠 and
 * 踊ってみた) when they have some, so it never reads as an empty page.
 */
export function talentMusicDescription(
  meta: Dictionary['meta'],
  name: string,
  { covers, originals, others = 0 }: { covers: number; originals: number; others?: number },
  locale: Locale,
): string {
  const number = new Intl.NumberFormat(locale);
  const count = (value: number, one: string, other: string) =>
    value === 1 ? one : fillTemplate(other, { count: number.format(value) });
  if (covers + originals === 0) {
    return others > 0
      ? fillTemplate(meta.talentMusicDescriptionOthers, {
          name,
          others: count(others, meta.talentMusicOthersOne, meta.talentMusicOthersOther),
        })
      : fillTemplate(meta.talentMusicDescriptionNone, { name });
  }
  const coversText = count(covers, meta.talentMusicCoversOne, meta.talentMusicCoversOther);
  const originalsText = count(
    originals,
    meta.talentMusicOriginalsOne,
    meta.talentMusicOriginalsOther,
  );
  // A kind they have none of is left out, never counted as 0.
  const counts =
    covers === 0
      ? originalsText
      : originals === 0
        ? coversText
        : fillTemplate(meta.talentMusicCountsBoth, {
            covers: coversText,
            originals: originalsText,
          });
  return fillTemplate(meta.talentMusicDescription, { name, counts });
}

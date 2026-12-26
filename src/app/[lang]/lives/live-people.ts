import 'server-only';

import type { LivePerson } from '@/components/LiveTimeline/LiveTimeline';
import { TALENT_PICTURES } from '@/data/talent-pictures';
import { getTalents } from '@/db/queries';
import type { LivePerformer } from '@/domain/live/live';
import { talentPath } from '@/domain/talent/talent-url';
import { UNKNOWN_TALENT_COLOR } from '@/domain/view/refs';
import type { Locale } from '@/i18n/config';
import { localizedTalentName } from '@/i18n/talent-name';

const PICTURES = new Map(TALENT_PICTURES.map((picture) => [picture.talentId, picture]));

/** Turns the performers in `src/data/lives.ts` into what the lives pages show of them. */
export async function livePeople(
  locale: Locale,
): Promise<(performer: LivePerformer) => LivePerson> {
  const talents = new Map((await getTalents()).map((talent) => [talent.id, talent]));
  return (performer) => {
    // Not in the roster: a name, without a link or an avatar.
    if (typeof performer !== 'string') return { id: null, name: performer.name[locale] };
    const talent = talents.get(performer);
    return {
      id: performer,
      name: talent ? localizedTalentName(talent, locale) : performer,
      color: talent?.color ?? UNKNOWN_TALENT_COLOR,
      picture: PICTURES.get(performer),
      href: talentPath(locale, performer),
    };
  };
}

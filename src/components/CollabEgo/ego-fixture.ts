import { TALENT_PICTURES } from '@/data/talent-pictures';
import { buildEgoMap } from '@/domain/collab/ego-map';
import { GENERATION_BRANCH, type Talent } from '@/domain/types';
import type { Locale } from '@/i18n/config';
import { localizedGenerationLabel } from '@/i18n/generation-label';
import { localizedTalentName } from '@/i18n/talent-name';

import type { CollabEgoProps } from './CollabEgo';

const pictureOf = (id: string) => {
  const found = TALENT_PICTURES.find((picture) => picture.talentId === id);
  return found ? { videoId: found.videoId, crop: found.crop } : undefined;
};

/**
 * For the stories and tests: `centre` in the middle, with `partners` and their
 * shared-stream counts, as the collab view builds them.
 */
export function egoFixture(
  roster: readonly Talent[],
  centreId: string,
  partners: readonly (readonly [id: string, sharedStreams: number])[],
  locale: Locale = 'ja',
  counts: { guestAppearances: number; hostedStreams: number } = {
    guestAppearances: 1101,
    hostedStreams: 1156,
  },
): Pick<CollabEgoProps, 'centre' | 'map'> {
  const byId = new Map(roster.map((talent) => [talent.id, talent]));
  const person = (id: string) => {
    const talent = byId.get(id);
    if (!talent) throw new Error(`No talent ${id}`);
    return {
      id,
      name: localizedTalentName(talent, locale),
      color: talent.color,
      picture: pictureOf(id),
    };
  };
  const centre = byId.get(centreId);
  if (!centre) throw new Error(`No talent ${centreId}`);
  const map = buildEgoMap(
    partners.map(([talentId, sharedStreams]) => ({ talentId, sharedStreams })),
  );
  return {
    centre: {
      ...person(centreId),
      branch: GENERATION_BRANCH[centre.generation],
      generation: localizedGenerationLabel(centre.generation, locale),
      ...counts,
    },
    map: { ...map, partners: map.partners.map((p) => ({ ...p, ...person(p.talentId) })) },
  };
}

/** Hoshimachi Suisei's eight, with the counts in the approved design (#417). */
export const SUISEI_PARTNERS = [
  ['miko', 641],
  ['fubuki', 431],
  ['towa', 353],
  ['noel', 280],
  ['oozora-subaru', 259],
  ['omaru-polka', 241],
  ['watame', 229],
  ['nekomata-okayu', 222],
] as const;

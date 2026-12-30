import { groupsOf } from '@/data/talent-groups';
import {
  BRANCH_LABELS,
  GENERATION_BRANCH,
  type GenerationId,
  type Talent,
  UNIT_LABELS,
  UNIT_LABELS_JA,
} from '@/domain/types';
import type { Locale } from './config';

/** A group's name in two parts: the branch, then the unit inside it. */
export interface AffiliationParts {
  /** "JP", "EN" or "ID". */
  branch: string;
  /** "Gen 3", "Justice", "ReGLOSS"; 「3期生」 in Japanese. */
  unit: string;
}

/**
 * The branch and the unit, apart, for a place that shows the branch as its own
 * link (the talent hero). Put them back together with a space, as
 * `affiliationLabel` does.
 */
export function affiliationParts(generation: GenerationId, locale: Locale): AffiliationParts {
  return {
    branch: BRANCH_LABELS[GENERATION_BRANCH[generation]],
    unit: (locale === 'ja' ? UNIT_LABELS_JA[generation] : undefined) ?? UNIT_LABELS[generation],
  };
}

/**
 * One group's name, the same way on every page and in both languages (#431):
 * the branch, a space, then the unit. "JP Gen 3", "ID Gen 3", "EN Justice",
 * "JP ReGLOSS"; 「JP 3期生」 and 「ID 3期生」 in Japanese. The branch always comes
 * first, so the numbered generations of JP and ID can't be confused, and it is
 * never said twice. For a person, use `talentAffiliationLabel`: they can be in two.
 */
export function affiliationLabel(generation: GenerationId, locale: Locale): string {
  const { branch, unit } = affiliationParts(generation, locale);
  return `${branch} ${unit}`;
}

/** Between a talent's two groups in a label. */
const GROUP_JOIN: Record<Locale, string> = { ja: '・', en: ' & ' };

/**
 * A talent's affiliation: as `affiliationLabel`, with both groups for someone in two
 * (#654). 「JP 1期生・ゲーマーズ」, "JP Gen 1 & Gamers". The same on every page, however
 * narrow the place: it wraps between the groups (`AffiliationText`).
 */
export function talentAffiliationLabel(
  talent: Pick<Talent, 'id' | 'generation'>,
  locale: Locale,
): string {
  const { branch } = affiliationParts(talent.generation, locale);
  const units = groupsOf(talent).map((group) => affiliationParts(group, locale).unit);
  return `${branch} ${units.join(GROUP_JOIN[locale])}`;
}

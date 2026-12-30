import { Fragment } from 'react';

/** The label at the only places it may break: one part for one group, two for two. */
export const affiliationLines = (label: string): string[] => label.split(/(?<=・)|(?<=&) /);

/**
 * A talent's affiliation (`talentAffiliationLabel`) as text. With two groups (#654), a
 * line breaks only between them: 「JP 1期生・」 then 「ゲーマーズ」, never inside one. With
 * one group it is the plain text.
 */
export function AffiliationText({ label }: { label: string }) {
  const groups = affiliationLines(label);
  if (groups.length === 1) return label;
  const between = label.includes('& ') ? ' ' : <wbr />;
  return groups.map((group, index) => (
    <Fragment key={group}>
      {index > 0 ? between : null}
      <span className="whitespace-nowrap">{group}</span>
    </Fragment>
  ));
}

import { BranchSection } from '@/components/BranchSection/BranchSection';
import { yearIfNew } from '@/components/LiveRow/LiveRow';
import { LiveFaceRow } from '@/components/LiveTimeline/LiveTimeline';
import type { LiveRowItem } from '@/domain/view/live';
import type { Dictionary } from '@/i18n/types';
import { fillTemplate } from '@/utils/template';

export interface BranchLivesProps {
  /** 「JP」 */
  branch: string;
  /** Soonest first. `people` and `headCount` are only the branch's. */
  lives: readonly LiveRowItem[];
  allHref: string;
  labels: Dictionary['branch']['lives'];
  rowLabels: Dictionary['lives'];
}

/**
 * The next lives with someone from the branch in them (#651), in the rows of `/lives`. A fes.
 * has a row like the others: its wall would be of people from every branch.
 *
 * With none it shows nothing, on purpose (#529), like a talent's lives: most are for several
 * branches, so 「まだありません」 would read as something this one lacks.
 */
export function BranchLives({ branch, lives, allHref, labels, rowLabels }: BranchLivesProps) {
  if (lives.length === 0) return null;
  // For screen readers: these aren't all the performers.
  const cast = fillTemplate(labels.cast, { branch, names: '{names}' });
  return (
    <BranchSection
      id="lives"
      heading={labels.heading}
      note={labels.note}
      more={{ label: labels.all, href: allHref }}
    >
      <ul>
        {lives.map((live, index) => (
          <li key={live.slug} data-testid={`live-${live.slug}`}>
            <LiveFaceRow
              live={live}
              year={yearIfNew(lives, index)}
              labels={{ ...rowLabels, cast }}
            />
          </li>
        ))}
      </ul>
    </BranchSection>
  );
}

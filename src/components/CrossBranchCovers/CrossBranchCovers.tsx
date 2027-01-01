import { BranchPeople, type BranchPerson } from '@/components/BranchPeople/BranchPeople';
import type { BranchId } from '@/domain/types';
import type { Dictionary } from '@/i18n/types';
import { fillTemplate } from '@/utils/template';

/**
 * Cross-branch discovery section for the song hub (issue #176) — a pure Server
 * Component that shows, branch by branch, who has covered a song when it has
 * spread beyond one hololive branch. The page derives the groups with
 * `crossBranchOf()` and resolves the display names; this component only renders.
 *
 * No-shaming: branches and singers appear in a fixed order (canonical branch
 * order; first-sung order within a branch) — never by view/version count. There
 * are no rank numbers or bars, only the fact that a song crossed the org.
 *
 * Renders nothing when `groups` is empty (a single-branch song), so the page can
 * drop it in unconditionally.
 */
export type CrossBranchLabels = Dictionary['music']['songHub']['crossBranch'];

/** One branch's row: the branch's display code + its singers. */
export interface CrossBranchGroupView {
  branch: BranchId;
  /** Display label for the branch (e.g. "JP", "EN") — `BRANCH_LABELS[branch]`. */
  branchLabel: string;
  talents: readonly BranchPerson[];
  versionCount: number;
}

export interface CrossBranchCoversProps {
  groups: CrossBranchGroupView[];
  labels?: CrossBranchLabels;
  className?: string;
}

export const DEFAULT_LABELS: CrossBranchLabels = {
  heading: 'Sung across branches',
  sub: 'This song has travelled beyond one branch — here is who has carried it, branch by branch.',
  listAria: 'Singers by hololive branch',
  versions: 'Videos: {count}',
};

/**
 * A song's videos by branch. With one branch only, the page passes no groups and this shows
 * nothing, on purpose (#176, #529): it would repeat the list of videos above it.
 */
export function CrossBranchCovers({
  groups,
  labels = DEFAULT_LABELS,
  className,
}: CrossBranchCoversProps) {
  if (groups.length === 0) return null;

  return (
    <section aria-label={labels.heading} className={className} data-testid="cross-branch">
      <h2 className="font-light text-2xl leading-[1.3] tracking-[-0.02em] md:text-[28px]">
        {labels.heading}
      </h2>
      <p className="mt-1 text-muted text-sm leading-[1.6]">{labels.sub}</p>

      <ul aria-label={labels.listAria} className="mt-3.5">
        {groups.map(({ branch, branchLabel, versionCount, talents }) => (
          <li
            key={branch}
            className="grid gap-3 border-line border-t py-5 lg:grid-cols-[120px_minmax(0,1fr)] lg:gap-6"
            data-testid={`cross-branch-${branch}`}
          >
            <div className="flex items-baseline gap-2.5 self-start">
              <h3
                id={`cross-branch-name-${branch}`}
                className="font-light text-2xl leading-[1.3] tracking-[-0.02em] md:text-[28px]"
              >
                {branchLabel}
              </h3>
              <span className="whitespace-nowrap text-muted text-sm tabular-nums">
                {fillTemplate(labels.versions, { count: versionCount })}
              </span>
            </div>
            <BranchPeople people={talents} wide labelledBy={`cross-branch-name-${branch}`} />
          </li>
        ))}
      </ul>
    </section>
  );
}

import type { BranchId } from '@/domain/types';
import type { Dictionary } from '@/i18n/types';
import { cn } from '@/utils/cn';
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

/** One singer chip in a branch row — name resolved by the page. */
export interface CrossBranchTalentView {
  id: string;
  name: string;
  color: string;
}

/** One branch's row: the branch's display code + its singers. */
export interface CrossBranchGroupView {
  branch: BranchId;
  /** Display label for the branch (e.g. "JP", "EN") — `BRANCH_LABELS[branch]`. */
  branchLabel: string;
  talents: CrossBranchTalentView[];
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
  versions: '{count} versions',
};

export function CrossBranchCovers({
  groups,
  labels = DEFAULT_LABELS,
  className,
}: CrossBranchCoversProps) {
  if (groups.length === 0) return null;

  return (
    <section
      aria-label={labels.heading}
      className={cn('flex flex-col gap-3', className)}
      data-testid="cross-branch"
    >
      <div className="flex flex-col gap-1">
        <h2 className="font-semibold text-lg text-white/90">{labels.heading}</h2>
        <p className="text-sm text-white/55">{labels.sub}</p>
      </div>

      <ul aria-label={labels.listAria} className="flex flex-col gap-2.5">
        {groups.map((group) => (
          <li
            key={group.branch}
            className="flex flex-wrap items-center gap-x-3 gap-y-1.5"
            data-testid={`cross-branch-${group.branch}`}
          >
            <span className="inline-flex shrink-0 items-center gap-1.5">
              <span className="inline-flex items-center rounded-full bg-white/10 px-2.5 py-0.5 font-semibold text-white/80 text-xs">
                {group.branchLabel}
              </span>
              <span className="text-white/35 text-xs tabular-nums">
                {fillTemplate(labels.versions, { count: group.versionCount })}
              </span>
            </span>
            <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-white/70">
              {group.talents.map((talent) => (
                <span key={talent.id} className="inline-flex items-center gap-1.5">
                  <span
                    aria-hidden="true"
                    className="inline-block h-2 w-2 shrink-0 rounded-full"
                    style={{ backgroundColor: talent.color }}
                  />
                  {talent.name}
                </span>
              ))}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

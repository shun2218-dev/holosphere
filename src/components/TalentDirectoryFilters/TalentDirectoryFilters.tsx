import Link from 'next/link';

import { LinkPendingRing } from '@/components/LinkPendingRing/LinkPendingRing';
import { Icon } from '@/components/ui/Icon';
import type { TalentDirectoryFilter } from '@/domain/talent/talent-directory';
import { talentHiddenFormParams, talentsHref } from '@/domain/talent/talent-url';
import { BRANCH_LABELS, BRANCHES, type BranchId } from '@/domain/types';
import type { Locale } from '@/i18n/config';
import type { Dictionary } from '@/i18n/types';
import { cn } from '@/utils/cn';

/**
 * The `/talents` directory's controls (epic #222, issue #224): a name search and
 * the branch chips. A Server Component with no client code of its own (only the
 * ring a pressed chip shows while its page loads, #490): the search
 * is a plain `GET` form and every chip is a real `<Link>`, so the URL stays the
 * single source of truth and back/forward and shared links just work. Same
 * grammar and the same trade-offs as the music catalog's controls.
 *
 * Rules (pinned by the URL-codec tests):
 *   - Searching preserves the selected branch (it rides along as a hidden input).
 *   - A chip *toggles*: selecting the active branch again clears it.
 *   - Selection is never conveyed by color alone — the active link is also
 *     underlined, and gets `aria-current="true"` and an sr-only hint.
 *   - Counts are how many *active* talents choosing that chip would show, given
 *     the current query (#429). When only people who graduated or ended their
 *     activities match, every count is 0, so a note says how many matched there.
 */
export type TalentDirectoryFiltersLabels = Dictionary['talents']['filters'];

export interface TalentDirectoryFiltersProps {
  lang: string;
  /** Current URL state. */
  filter: TalentDirectoryFilter;
  /** Per-branch counts of active people for the current query (`branchCounts`, #429). */
  counts: Record<BranchId, number>;
  /**
   * How many people who graduated or ended their activities are listed while no
   * active talent is. Above 0, a note under the tabs says so. Defaults to 0.
   */
  onlyEnded?: number;
  /** Locale-resolved strings. Defaults to English so the component stands alone. */
  labels?: TalentDirectoryFiltersLabels;
  /** Active locale — drives `Intl` number formatting of the counts. */
  locale?: Locale;
  className?: string;
}

export const DEFAULT_LABELS: TalentDirectoryFiltersLabels = {
  searchLabel: 'Search talents',
  searchPlaceholder: 'Talent name',
  searchSubmit: 'Search',
  branchGroup: 'Branch',
  allBranches: 'All',
  withCount: '{label} {count}',
  selectedHint: 'Selected — select again to remove',
  clearAll: 'Clear all filters',
  onlyEndedOne: 'No active talents match. 1 in Graduated or no longer active',
  onlyEndedOther: 'No active talents match. {count} in Graduated or no longer active',
};

/** `relative` places the pending ring just after the label, in the gap (#490). */
const LINK =
  'relative inline-flex min-h-11 min-w-11 items-center hover:text-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus';

const branchClass = (active: boolean) =>
  cn(LINK, active ? 'text-accent underline decoration-1 underline-offset-8' : 'text-ink');

export function TalentDirectoryFilters({
  lang,
  filter,
  counts,
  onlyEnded = 0,
  labels = DEFAULT_LABELS,
  locale = 'en',
  className,
}: TalentDirectoryFiltersProps) {
  const inputId = 'talent-search-q';
  const format = (n: number) => new Intl.NumberFormat(locale).format(n);
  const withCount = (label: string, count: number) =>
    labels.withCount.replace('{label}', label).replace('{count}', format(count));
  const total = BRANCHES.reduce((sum, branch) => sum + counts[branch], 0);

  return (
    <div className={className}>
      <form
        method="GET"
        action={`/${lang}/talents`}
        role="search"
        aria-label={labels.searchLabel}
        className="flex w-full items-center gap-4 border-accent border-b-2"
        data-testid="talent-search-form"
      >
        {talentHiddenFormParams(filter).map(([name, value]) => (
          <input key={name} type="hidden" name={name} value={value} />
        ))}
        <label htmlFor={inputId} className="sr-only">
          {labels.searchLabel}
        </label>
        <input
          id={inputId}
          type="search"
          name="q"
          defaultValue={filter.q ?? ''}
          placeholder={labels.searchPlaceholder}
          className="min-w-0 flex-1 appearance-none bg-transparent pt-2 pb-3 font-light text-[30px] text-ink leading-[1.3] tracking-[-0.03em] placeholder:text-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-4 md:text-[60px]"
          data-testid="talent-search-input"
        />
        <button
          type="submit"
          aria-label={labels.searchSubmit}
          className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-accent text-on-accent transition hover:brightness-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-4 motion-reduce:transition-none"
        >
          <Icon name="search" size="lg" />
        </button>
      </form>

      <nav
        aria-label={labels.branchGroup}
        className="mt-3 flex flex-wrap gap-x-4 text-[15px] tabular-nums md:gap-x-7 md:text-base"
      >
        <Link
          href={talentsHref(lang, { ...filter, branch: undefined })}
          aria-current={filter.branch ? undefined : 'true'}
          data-testid="talent-branch-all"
          className={branchClass(!filter.branch)}
        >
          {withCount(labels.allBranches, total)}
          <LinkPendingRing />
        </Link>

        {BRANCHES.map((branch) => {
          const active = filter.branch === branch;
          return (
            <Link
              key={branch}
              // Toggling: selecting the active branch again clears it.
              href={talentsHref(lang, { ...filter, branch: active ? undefined : branch })}
              aria-current={active ? 'true' : undefined}
              data-testid={`talent-branch-${branch}`}
              className={branchClass(active)}
            >
              {withCount(BRANCH_LABELS[branch], counts[branch])}
              {active && <span className="sr-only"> — {labels.selectedHint}</span>}
              <LinkPendingRing />
            </Link>
          );
        })}

        {/* Without a search, "All" already does the same. */}
        {filter.q ? (
          <Link
            href={talentsHref(lang)}
            data-testid="talent-clear-filters"
            className={cn(LINK, 'text-muted')}
          >
            {labels.clearAll}
            <LinkPendingRing />
          </Link>
        ) : null}
      </nav>

      {onlyEnded > 0 ? (
        <p className="mt-1 text-muted text-sm" data-testid="talent-only-ended">
          {onlyEnded === 1
            ? labels.onlyEndedOne
            : labels.onlyEndedOther.replace('{count}', format(onlyEnded))}
        </p>
      ) : null}
    </div>
  );
}

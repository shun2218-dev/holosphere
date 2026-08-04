import Link from 'next/link';

import { Icon } from '@/components/ui/Icon';
import type { TalentDirectoryFilter } from '@/domain/talent/talent-directory';
import { talentHiddenFormParams, talentsHref } from '@/domain/talent/talent-url';
import { BRANCH_LABELS, BRANCHES, type BranchId } from '@/domain/types';
import type { Locale } from '@/i18n/config';
import type { Dictionary } from '@/i18n/types';
import { cn } from '@/utils/cn';

/**
 * The `/talents` directory's controls (epic #222, issue #224): a name search and
 * the branch chips. A pure Server Component with **zero client JS** — the search
 * is a plain `GET` form and every chip is a real `<Link>`, so the URL stays the
 * single source of truth and back/forward and shared links just work. Same
 * grammar and the same trade-offs as the music catalog's controls.
 *
 * Rules (pinned by the URL-codec tests):
 *   - Searching preserves the selected branch (it rides along as a hidden input).
 *   - A chip *toggles*: selecting the active branch again clears it.
 *   - Selection is never conveyed by color alone — the active chip also gets
 *     `aria-current="true"`, a check icon, and an sr-only hint.
 *   - Counts are how many talents choosing that chip would show, given the
 *     current query.
 */
export type TalentDirectoryFiltersLabels = Dictionary['talents']['filters'];

export interface TalentDirectoryFiltersProps {
  lang: string;
  /** Current URL state. */
  filter: TalentDirectoryFilter;
  /** Per-branch result counts for the current query (`branchCounts`). */
  counts: Record<BranchId, number>;
  /** Locale-resolved strings. Defaults to English so the component stands alone. */
  labels?: TalentDirectoryFiltersLabels;
  /** Active locale — drives `Intl` number formatting of the counts. */
  locale?: Locale;
  className?: string;
}

export const DEFAULT_LABELS: TalentDirectoryFiltersLabels = {
  searchLabel: 'Search talents',
  searchPlaceholder: 'Search by name…',
  searchSubmit: 'Search',
  branchGroup: 'Branch',
  allBranches: 'All',
  withCount: '{label} ({count})',
  selectedHint: 'Selected — select again to remove',
  clearAll: 'Clear all filters',
};

const chipClass = (active: boolean) =>
  cn(
    'inline-flex items-center gap-1 rounded-full border px-3 py-1 text-sm transition motion-reduce:transition-none',
    active
      ? 'border-fuchsia-400/60 bg-fuchsia-400/15 text-white'
      : 'border-white/10 bg-white/5 text-white/60 hover:border-white/20 hover:text-white',
  );

export function TalentDirectoryFilters({
  lang,
  filter,
  counts,
  labels = DEFAULT_LABELS,
  locale = 'en',
  className,
}: TalentDirectoryFiltersProps) {
  const inputId = 'talent-search-q';
  const format = (n: number) => new Intl.NumberFormat(locale).format(n);
  const withCount = (label: string, count: number) =>
    labels.withCount.replace('{label}', label).replace('{count}', format(count));
  const total = BRANCHES.reduce((sum, branch) => sum + counts[branch], 0);
  const hasFilter = Boolean(filter.q || filter.branch);

  return (
    <div className={cn('flex flex-col gap-4', className)}>
      <form
        method="GET"
        action={`/${lang}/talents`}
        role="search"
        aria-label={labels.searchLabel}
        className="flex w-full max-w-xl items-center gap-2"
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
          className="min-w-0 flex-1 rounded-full border border-white/10 bg-white/5 px-4 py-2 text-sm text-white/90 placeholder:text-white/40 focus:border-fuchsia-400/60 focus:outline-none focus:ring-1 focus:ring-fuchsia-400/40"
          data-testid="talent-search-input"
        />
        <button
          type="submit"
          className="shrink-0 rounded-full border border-white/10 bg-white/10 px-4 py-2 font-medium text-sm text-white/80 transition hover:bg-white/15 hover:text-white motion-reduce:transition-none"
        >
          {labels.searchSubmit}
        </button>
      </form>

      <nav aria-label={labels.branchGroup} className="flex flex-wrap items-center gap-2">
        <Link
          href={talentsHref(lang, { ...filter, branch: undefined })}
          aria-current={filter.branch ? undefined : 'true'}
          data-testid="talent-branch-all"
          className={chipClass(!filter.branch)}
        >
          {!filter.branch && <Icon name="check" />}
          {withCount(labels.allBranches, total)}
        </Link>

        {BRANCHES.map((branch) => {
          const active = filter.branch === branch;
          return (
            <Link
              key={branch}
              // Toggling: selecting the active chip again clears the branch.
              href={talentsHref(lang, { ...filter, branch: active ? undefined : branch })}
              aria-current={active ? 'true' : undefined}
              data-testid={`talent-branch-${branch}`}
              className={chipClass(active)}
            >
              {active && <Icon name="check" />}
              {withCount(BRANCH_LABELS[branch], counts[branch])}
              {active && <span className="sr-only"> — {labels.selectedHint}</span>}
            </Link>
          );
        })}

        {hasFilter && (
          <Link
            href={talentsHref(lang)}
            data-testid="talent-clear-filters"
            className="rounded-full px-3 py-1 text-sm text-white/50 underline-offset-2 transition hover:text-white hover:underline motion-reduce:transition-none"
          >
            {labels.clearAll}
          </Link>
        )}
      </nav>
    </div>
  );
}

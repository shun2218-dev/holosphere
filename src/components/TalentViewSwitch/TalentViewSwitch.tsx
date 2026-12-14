import Link from 'next/link';

import { LinkPendingRing } from '@/components/LinkPendingRing/LinkPendingRing';
import { loadingPlaceholder } from '@/components/ui/loading-placeholder';
import { TALENT_VIEWS, type TalentView, talentViewHref } from '@/domain/talent/talent-view';
import type { Locale } from '@/i18n/config';
import { cn } from '@/utils/cn';

export interface TalentViewSwitchLabels {
  /** 「一覧」「コラボ」「アクティビティ」. */
  views: Record<TalentView, string>;
  /** The nav's name for screen readers. */
  aria: string;
}

export interface TalentViewSwitchProps {
  locale: Locale;
  labels: TalentViewSwitchLabels;
  active: TalentView;
}

const VIEW_SWITCH = 'flex flex-wrap gap-x-6';

/**
 * The padding makes 「一覧」 wide enough to tap, without widening the gaps. `relative`
 * and `--link-pad-end` (the same as `px-1.5`) place the pending ring just after the
 * label, in the gap.
 */
const VIEW_LINK =
  '-mx-1.5 relative inline-flex min-h-11 min-w-11 items-center justify-center px-1.5 [--link-pad-end:0.375rem]';

/**
 * The `/talents` presentation picker: `<Link>`s, so each view has a URL to share.
 * The one pressed turns the accent and gets a spinning ring while its view loads
 * (#490), and stays bright while the page under it dims (`data-nav-keep`).
 */
export function TalentViewSwitch({ locale, labels, active }: TalentViewSwitchProps) {
  return (
    <nav aria-label={labels.aria} className={VIEW_SWITCH} data-testid="talent-view-switch">
      {TALENT_VIEWS.map((view) => (
        <Link
          key={view}
          href={talentViewHref(locale, view)}
          aria-current={view === active ? 'true' : undefined}
          data-testid={`talent-view-${view}`}
          className={cn(
            VIEW_LINK,
            'hover:text-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus has-[[data-pending]]:text-accent',
            view === active && 'text-accent underline decoration-1 underline-offset-8',
          )}
        >
          {labels.views[view]}
          <LinkPendingRing />
        </Link>
      ))}
    </nav>
  );
}

/**
 * The prerendered picker: it looks the same as the real one, but has no links. The
 * real one replaces it when it streams in, so a link with keyboard focus would lose
 * it. It's hidden from screen readers, which get the real one.
 */
export function TalentViewSwitchFallback({
  labels,
}: {
  labels: Pick<TalentViewSwitchLabels, 'views'>;
}) {
  return (
    <div aria-hidden="true" className={VIEW_SWITCH} {...loadingPlaceholder}>
      {TALENT_VIEWS.map((view) => (
        <span key={view} className={VIEW_LINK}>
          {labels.views[view]}
        </span>
      ))}
    </div>
  );
}

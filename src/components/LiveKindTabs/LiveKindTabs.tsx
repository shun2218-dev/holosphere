import Link from 'next/link';

import { LinkPendingRing } from '@/components/LinkPendingRing/LinkPendingRing';
import { LIVE_KINDS, type LiveFilter, type LiveKind } from '@/domain/live/live';
import { livesPath } from '@/domain/live/live-url';
import type { Locale } from '@/i18n/config';
import type { Dictionary } from '@/i18n/types';
import { cn } from '@/utils/cn';
import { fillTemplate } from '@/utils/template';

export interface LiveKindTabsProps {
  locale: Locale;
  filter: LiveFilter;
  /** How many lives each tab shows, with the chosen performer if there is one. */
  counts: Record<LiveKind, number>;
  labels: Dictionary['lives']['kinds'];
}

/**
 * The kinds of live on `/lives`, each a link to the same list with only that kind
 * (#503). A kind with nothing to show is left out, unless it is the one chosen.
 */
export function LiveKindTabs({ locale, filter, counts, labels }: LiveKindTabsProps) {
  const total = LIVE_KINDS.reduce((sum, kind) => sum + counts[kind], 0);
  const kinds = LIVE_KINDS.filter((kind) => counts[kind] > 0 || kind === filter.kind);
  return (
    <nav
      aria-label={labels.aria}
      className="mt-2 flex flex-wrap gap-x-5 text-base tabular-nums md:mt-[18px] md:gap-x-7"
    >
      {([null, ...kinds] as const).map((kind) => {
        const active = kind === filter.kind;
        return (
          <Link
            key={kind ?? 'all'}
            href={livesPath(locale, { ...filter, kind })}
            aria-current={active ? 'true' : undefined}
            data-testid={`live-kind-${kind ?? 'all'}`}
            className={cn(
              'relative inline-flex min-h-11 min-w-11 items-center hover:text-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus',
              active && 'text-accent underline decoration-1 underline-offset-8',
            )}
          >
            {fillTemplate(labels.withCount, {
              label: kind ? labels[kind] : labels.all,
              count: kind ? counts[kind] : total,
            })}
            {active ? <span className="sr-only"> — {labels.selectedHint}</span> : null}
            <LinkPendingRing />
          </Link>
        );
      })}
    </nav>
  );
}

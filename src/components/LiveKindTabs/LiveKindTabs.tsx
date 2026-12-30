import Link from 'next/link';

import { LinkPendingRing } from '@/components/LinkPendingRing/LinkPendingRing';
import { LIVE_KINDS, type LiveKind } from '@/domain/live/live';
import { type LiveListChoice, livesPath } from '@/domain/live/live-url';
import type { Locale } from '@/i18n/config';
import type { Dictionary } from '@/i18n/types';
import { cn } from '@/utils/cn';
import { fillTemplate } from '@/utils/template';

export interface LiveKindTabsProps {
  locale: Locale;
  /** Another kind keeps the performer and the view. */
  choice: LiveListChoice;
  /** How many lives of each kind in every year, with the chosen performer if there is one. */
  counts: Record<LiveKind, number>;
  labels: Dictionary['lives']['kinds'];
}

/**
 * The kinds of live on `/lives`, each a link to the same list with only that kind
 * (#503). On a 390px phone all five fit one row (#641). A kind with nothing to show is left out, unless it is the one chosen.
 */
export function LiveKindTabs({ locale, choice, counts, labels }: LiveKindTabsProps) {
  const total = LIVE_KINDS.reduce((sum, kind) => sum + counts[kind], 0);
  const kinds = LIVE_KINDS.filter((kind) => counts[kind] > 0 || kind === choice.kind);
  return (
    <nav
      aria-label={labels.aria}
      className="flex min-w-0 flex-wrap gap-x-4 text-[15px] tabular-nums md:gap-x-7 md:text-base"
    >
      {([null, ...kinds] as const).map((kind) => {
        const active = kind === choice.kind;
        return (
          <Link
            key={kind ?? 'all'}
            href={livesPath(locale, { ...choice, kind })}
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

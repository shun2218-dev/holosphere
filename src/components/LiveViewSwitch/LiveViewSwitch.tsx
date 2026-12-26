import Link from 'next/link';

import { LinkPendingRing } from '@/components/LinkPendingRing/LinkPendingRing';
import { Icon } from '@/components/ui/Icon';
import { LIVE_VIEWS, type LiveListChoice, livesPath } from '@/domain/live/live-url';
import type { Locale } from '@/i18n/config';
import type { Dictionary } from '@/i18n/types';
import { cn } from '@/utils/cn';

export interface LiveViewSwitchProps {
  locale: Locale;
  /** The other view keeps the filters. */
  choice: LiveListChoice;
  labels: Dictionary['lives']['views'];
}

/**
 * The list or the calendar on `/lives` (#512): two icons joined in one square frame, the
 * one shown filled in. Each is a link, so either view can be shared.
 */
export function LiveViewSwitch({ locale, choice, labels }: LiveViewSwitchProps) {
  return (
    <nav
      aria-label={labels.aria}
      className="flex shrink-0 border border-accent"
      data-testid="live-view-switch"
    >
      {LIVE_VIEWS.map((view, index) => {
        const active = view === choice.view;
        return (
          <Link
            key={view}
            href={livesPath(locale, { ...choice, view })}
            aria-label={labels[view]}
            title={labels[view]}
            aria-current={active ? 'true' : undefined}
            data-testid={`live-view-${view}`}
            className={cn(
              'relative grid size-11 place-items-center focus-visible:z-10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2 has-data-pending:z-10',
              index > 0 && 'border-accent border-l',
              active ? 'bg-accent text-on-accent' : 'text-accent hover:bg-accent/15',
            )}
          >
            <Icon
              name={view === 'list' ? 'list' : 'calendar'}
              size="lg"
              strokeLinecap="square"
              strokeLinejoin="miter"
            />
            <LinkPendingRing placement="corner" />
          </Link>
        );
      })}
    </nav>
  );
}

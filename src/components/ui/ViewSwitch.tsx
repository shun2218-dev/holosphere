import Link from 'next/link';

import { LinkPendingRing } from '@/components/LinkPendingRing/LinkPendingRing';
import { cn } from '@/utils/cn';

import { Icon, type IconName } from './Icon';
import { loadingPlaceholder } from './loading-placeholder';

export interface ViewSwitchItem {
  id: string;
  /** Shown, or with an `icon` the link's name and tooltip. */
  label: string;
  icon?: IconName;
}

export interface ViewSwitchProps {
  /** In display order. Each has an address of its own, so any view can be shared. */
  views: readonly (ViewSwitchItem & { href: string })[];
  /** The `id` of the view that is shown. */
  active: string;
  /** The nav's name for screen readers. */
  label: string;
  /** `talent-view` gives `talent-view-switch` and `talent-view-<id>`. */
  testId: string;
  /** On a phone, as wide as the page: for a switch that always has a row to itself. */
  wide?: boolean;
}

const frameClass = (wide: boolean) =>
  cn('flex shrink-0 border border-accent', wide && 'max-md:w-full');

/** At least 44px each way inside the frame. The line between two is part of the second. */
const itemClass = ({ icon }: ViewSwitchItem, index: number, wide: boolean) =>
  cn(
    'relative grid h-11 place-items-center whitespace-nowrap',
    icon
      ? index > 0
        ? 'w-[45px]'
        : 'w-11'
      : 'min-w-11 px-3 text-[15px] max-[399px]:px-2.5 max-[359px]:px-[7px] max-[359px]:text-sm md:px-[18px]',
    index > 0 && 'border-accent border-l',
    wide && 'max-md:flex-auto',
  );

/** Words, or a square icon. */
function Face({ label, icon }: ViewSwitchItem) {
  return icon ? (
    <Icon name={icon} size="lg" strokeLinecap="square" strokeLinejoin="miter" />
  ) : (
    label
  );
}

/**
 * How a list page's things are shown (#641): links joined in one square frame, the view
 * shown filled in, in words or icons. The same on every list page, in its `PageHeader`.
 * The link someone pressed gets a ring on its corner while its view loads (#490).
 */
export function ViewSwitch({ views, active, label, testId, wide = false }: ViewSwitchProps) {
  return (
    <nav aria-label={label} className={frameClass(wide)} data-testid={`${testId}-switch`}>
      {views.map((view, index) => {
        const shown = view.id === active;
        return (
          <Link
            key={view.id}
            href={view.href}
            aria-label={view.icon ? view.label : undefined}
            title={view.icon ? view.label : undefined}
            aria-current={shown ? 'true' : undefined}
            data-testid={`${testId}-${view.id}`}
            className={cn(
              itemClass(view, index, wide),
              'focus-visible:z-10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2 has-data-pending:z-10',
              shown ? 'bg-accent text-on-accent' : 'text-accent hover:bg-accent/15',
            )}
          >
            <Face {...view} />
            <LinkPendingRing placement="corner" />
          </Link>
        );
      })}
    </nav>
  );
}

/**
 * Stands in for a switch that waits for the address: as big, with nothing filled in, so
 * nothing moves when the real one replaces it. It has no links, because one with keyboard
 * focus would lose it, and is hidden from screen readers.
 */
export function ViewSwitchFallback({
  views,
  wide = false,
}: {
  views: readonly ViewSwitchItem[];
  wide?: boolean;
}) {
  return (
    <div aria-hidden="true" className={frameClass(wide)} {...loadingPlaceholder}>
      {views.map((view, index) => (
        <span key={view.id} className={cn(itemClass(view, index, wide), 'text-accent')}>
          <Face {...view} />
        </span>
      ))}
    </div>
  );
}

import { Badge } from '@/components/ui/Badge';
import type { AnniversaryBadge } from '@/domain/song-anniversary';
import type { Locale } from '@/i18n/config';
import type { Dictionary } from '@/i18n/types';
import { cn } from '@/utils/cn';
import { fillTemplate } from '@/utils/template';

/**
 * Celebration badges for one song card (issue #175) — a pure, thin renderer over
 * {@link AnniversaryBadge} data the page derives with `anniversaryBadges()`. It
 * states a fact ("3-year anniversary", "1M+ views") and never ranks or compares,
 * so it is safe on any card under the no-shaming rule.
 *
 * Renders nothing when there is nothing to celebrate (empty `badges`), so callers
 * can drop it in unconditionally without guarding.
 */
export type AnniversaryLabels = Dictionary['music']['anniversary'];

export const DEFAULT_LABELS: AnniversaryLabels = {
  listAria: 'Milestones',
  anniversary: '{years}-year anniversary',
  viewMilestone: '{value}+ views',
};

export interface AnniversaryBadgesProps {
  badges: readonly AnniversaryBadge[];
  locale?: Locale;
  labels?: AnniversaryLabels;
  className?: string;
}

/** Compact view figure ("1M", "100K" / "100万"), matching the card stat rows. */
function formatThreshold(value: number, locale: Locale): string {
  return new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 1 }).format(
    value,
  );
}

function badgeText(badge: AnniversaryBadge, locale: Locale, labels: AnniversaryLabels): string {
  if (badge.kind === 'anniversary') {
    return fillTemplate(labels.anniversary, { years: badge.years });
  }
  return fillTemplate(labels.viewMilestone, { value: formatThreshold(badge.threshold, locale) });
}

/** Per-kind emoji + tint (emoji is `aria-hidden`; the text carries the meaning). */
const BADGE_STYLE: Record<AnniversaryBadge['kind'], { emoji: string; className: string }> = {
  anniversary: { emoji: '🎂', className: 'bg-rose-300/15 text-rose-200' },
  view_milestone: { emoji: '🏆', className: 'bg-amber-300/15 text-amber-200' },
};

export function AnniversaryBadges({
  badges,
  locale = 'en',
  labels = DEFAULT_LABELS,
  className,
}: AnniversaryBadgesProps) {
  if (badges.length === 0) return null;

  return (
    <ul
      aria-label={labels.listAria}
      className={cn('flex flex-wrap items-center gap-1.5', className)}
      data-testid="anniversary-badges"
    >
      {badges.map((badge) => {
        const style = BADGE_STYLE[badge.kind];
        const key =
          badge.kind === 'anniversary' ? `anniversary-${badge.years}` : `views-${badge.threshold}`;
        return (
          <li key={key}>
            <Badge size="sm" className={style.className} data-testid={`anniversary-${badge.kind}`}>
              <span aria-hidden="true">{style.emoji}</span>
              {badgeText(badge, locale, labels)}
            </Badge>
          </li>
        );
      })}
    </ul>
  );
}

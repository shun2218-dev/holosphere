import type { LiveRowItem } from '@/components/LiveTimeline/LiveTimeline';
import { shortLiveDates } from '@/domain/live/live-date';
import { livePath } from '@/domain/live/live-url';
import type { ListedLive } from '@/domain/live/talent-lives';
import type { Locale } from '@/i18n/config';

/** A live's row without its faces: `/lives` and a branch's page choose them differently. */
export function liveRow(
  { live, days, cities }: ListedLive,
  locale: Locale,
  nameJoin: string,
): Omit<LiveRowItem, 'isFes' | 'people' | 'headCount'> {
  return {
    slug: live.slug,
    href: livePath(locale, live.slug),
    title: live.title,
    date: shortLiveDates(days).join(nameJoin),
    startDate: days[0].startDate,
    venue: cities?.map((city) => city[locale]).join(nameJoin) ?? live.venue?.[locale] ?? null,
    stageCount: live.stageCount,
  };
}

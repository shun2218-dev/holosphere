import type { LiveRowItem } from '@/components/LiveTimeline/LiveTimeline';
import { shortLiveDates } from '@/domain/live/live-date';
import { livePath } from '@/domain/live/live-url';
import { isOnToday, type ListedLive } from '@/domain/live/talent-lives';
import type { Locale } from '@/i18n/config';
import type { Dictionary } from '@/i18n/types';

/** A live's row without its faces: `/lives` and a branch's page choose them differently. */
export function liveRow(
  listed: ListedLive,
  locale: Locale,
  { nameJoin, today: mark }: Pick<Dictionary['lives'], 'nameJoin' | 'today'>,
  /** `YYYY-MM-DD`, in Japan. */
  today: string,
): Omit<LiveRowItem, 'isFes' | 'people' | 'headCount'> {
  const { live, days, cities } = listed;
  return {
    slug: live.slug,
    href: livePath(locale, live.slug),
    title: live.title,
    date: shortLiveDates(days).join(nameJoin),
    startDate: days[0].startDate,
    mark: isOnToday(listed, today) ? mark : null,
    venue: cities?.map((city) => city[locale]).join(nameJoin) ?? live.venue?.[locale] ?? null,
    stageCount: live.stageCount,
  };
}

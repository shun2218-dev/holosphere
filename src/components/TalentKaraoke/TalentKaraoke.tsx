import Link from 'next/link';
import { Icon } from '@/components/ui/Icon';
import { VideoArt } from '@/components/VideoArt/VideoArt';
import { watchUrl } from '@/domain/view/refs';
import type { Locale } from '@/i18n/config';
import type { Dictionary } from '@/i18n/types';
import { formatCount, formatDuration } from '@/utils/format';
import { fillTemplate } from '@/utils/template';

/** One karaoke stream: what the card shows. */
export interface KaraokeVideo {
  id: string;
  title: string;
  /** ISO-8601. */
  startedAt: string;
  durationMin: number;
  /** Null when the count is hidden or not read yet: left out, never 0. */
  viewCount: number | null;
}

export interface TalentKaraokeProps {
  /** Newest first. */
  videos: readonly KaraokeVideo[];
  /** The heading's id: the page's 歌 section is named by it. */
  headingId: string;
  locale: Locale;
  labels: Dictionary['talent']['karaoke'];
  /** 「{count}回」 */
  viewsLabel: string;
  /** Read after each card: 「（新しいタブで開きます）」. */
  newTab: string;
  /**
   * Every karaoke stream of theirs, on their music page's 歌枠 tab: 「歌枠をすべて見る（6本）」.
   * Null to leave it out.
   */
  all?: { label: string; href: string } | null;
}

/** The day in Japan, without the year: 「11月30日」. */
function formatDay(iso: string, locale: Locale): string {
  return new Intl.DateTimeFormat(locale, {
    month: locale === 'ja' ? 'long' : 'short',
    day: 'numeric',
    timeZone: 'Asia/Tokyo',
  }).format(new Date(iso));
}

/**
 * The 歌 section for someone with no cover or original song yet, who sings in
 * karaoke streams (#427): says so, and shows those streams. When their first song
 * comes out, the page shows their songs here instead. With no karaoke stream either, it
 * says that they have none of these yet (#529).
 */
export function TalentKaraoke({
  videos,
  headingId,
  locale,
  labels,
  viewsLabel,
  newTab,
  all = null,
}: TalentKaraokeProps) {
  const title = (
    <h2
      id={headingId}
      className="font-light text-[28px] leading-[1.3] tracking-[-0.03em] lg:text-4xl"
    >
      {labels.heading}
    </h2>
  );
  if (videos.length === 0) {
    return (
      <div data-testid="talent-karaoke">
        {title}
        <p className="mt-4 text-muted text-sm" data-testid="talent-karaoke-empty">
          {labels.empty}
        </p>
      </div>
    );
  }
  return (
    <div data-testid="talent-karaoke">
      {title}
      <p className="mt-3 text-sm leading-[1.8]">{labels.lead}</p>
      <ul className="mt-5 grid grid-cols-1 gap-x-5 gap-y-6 sm:grid-cols-2">
        {videos.map((video) => (
          <li key={video.id} className="min-w-0">
            <a
              href={watchUrl(video.id)}
              target="_blank"
              rel="noopener noreferrer"
              data-testid={`talent-karaoke-${video.id}`}
              className="group block focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-4"
            >
              <VideoArt videoId={video.id} shape="wide" size="lg" />
              <span className="mt-2.5 line-clamp-2 font-medium leading-normal [overflow-wrap:anywhere] group-hover:text-accent">
                {video.title}
              </span>
              <span className="block text-[13px] text-muted tabular-nums">
                {[
                  labels.kind,
                  formatDay(video.startedAt, locale),
                  formatDuration(video.durationMin, locale),
                  video.viewCount === null
                    ? null
                    : fillTemplate(viewsLabel, { count: formatCount(video.viewCount, locale) }),
                ]
                  .filter((part) => part !== null)
                  .join(locale === 'ja' ? '・' : ' · ')}
              </span>
              <span className="sr-only">{newTab}</span>
            </a>
          </li>
        ))}
      </ul>
      {all ? (
        <Link
          href={all.href}
          data-testid="talent-karaoke-all"
          className="mt-5 inline-flex min-h-11 items-center gap-1 text-sm underline decoration-white/40 underline-offset-4 hover:text-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus"
        >
          {all.label}
          <Icon name="arrow-right" />
        </Link>
      ) : null}
      <p className={all ? 'mt-2 text-[13px] text-muted' : 'mt-5 text-[13px] text-muted'}>
        {labels.note}
      </p>
    </div>
  );
}

import { VideoArt } from '@/components/VideoArt/VideoArt';
import { type SongGains, songGrowth } from '@/domain/song/song-growth';
import type { HighlightVideo } from '@/domain/talent/music-highlights';
import { watchUrl } from '@/domain/view/refs';
import type { Locale } from '@/i18n/config';
import type { Dictionary } from '@/i18n/types';
import { formatCount, formatCountUp } from '@/utils/format';
import { fillTemplate } from '@/utils/template';

export interface TalentNearMilestonesProps {
  /** Songs close to their next round number, closest first (`buildMusicHighlights().near`). */
  videos: readonly HighlightVideo[];
  /** Views each video gained in its last 7 days, by id (#432), for the estimate. */
  gains: SongGains;
  /** A song shown above is close to its own, so the empty text says 「ほかに」. */
  otherNear?: boolean;
  locale: Locale;
  labels: {
    growth: Dictionary['talent']['songGrowth'];
    /** 「{count}回」 */
    count: string;
  };
}

/**
 * 「もうすぐ大台」 on the talent page (#432): only their own songs, unlike the activity
 * view's list of everyone's. The round number, what is left, and at the last 7 days'
 * pace about how many days. A song without a gain has no estimate. With no song
 * close, it says so (#529).
 */
export function TalentNearMilestones({
  videos,
  gains,
  otherNear = false,
  locale,
  labels,
}: TalentNearMilestonesProps) {
  const rows = videos.flatMap((video) => {
    const growth = songGrowth(video.viewCount, gains, video.id);
    return growth.milestone && video.viewCount !== null
      ? [{ video, views: video.viewCount, milestone: growth.milestone, eta: growth.etaDays }]
      : [];
  });
  const g = labels.growth;
  const title = (
    <h2 id="near-milestones" className="font-normal text-[17px] md:text-lg">
      {g.nearHeading}
    </h2>
  );
  if (rows.length === 0) {
    return (
      <section aria-labelledby="near-milestones" data-testid="talent-near-milestones">
        {title}
        <p className="mt-2 text-muted text-sm" data-testid="talent-near-milestones-empty">
          {otherNear ? g.nearEmptyOther : g.nearEmpty}
        </p>
      </section>
    );
  }
  const etaText = (days: number | null) =>
    days === null ? null : fillTemplate(days === 1 ? g.etaOne : g.eta, { days });
  return (
    <section aria-labelledby="near-milestones" data-testid="talent-near-milestones">
      {title}
      <ol className="mt-1">
        {rows.map(({ video, views, milestone, eta }) => (
          <li key={video.id} className="border-white/14 border-t">
            <a
              href={watchUrl(video.id)}
              target="_blank"
              rel="noopener noreferrer"
              data-testid={`near-milestone-${video.id}`}
              className="group grid grid-cols-[88px_minmax(0,1fr)] items-center gap-3 py-2.5 tabular-nums focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus md:grid-cols-[96px_minmax(0,1fr)_auto] md:gap-4"
            >
              <VideoArt videoId={video.id} shape="wide" size="sm" />
              <span className="flex min-w-0 flex-col">
                <span className="line-clamp-2 font-medium leading-[1.45] transition-colors group-hover:text-accent motion-reduce:transition-none">
                  {video.title}
                </span>
                <span className="text-[13px] text-muted max-md:hidden">
                  {fillTemplate(labels.count, { count: formatCount(views, locale) })}
                </span>
                <Goal
                  className="md:hidden"
                  target={formatCount(milestone.target, locale)}
                  rest={fillTemplate(g.nearRest, {
                    count: formatCountUp(milestone.remaining, locale),
                  })}
                  eta={etaText(eta)}
                />
              </span>
              <Goal
                className="text-right max-md:hidden"
                target={formatCount(milestone.target, locale)}
                rest={fillTemplate(g.nearRest, {
                  count: formatCountUp(milestone.remaining, locale),
                })}
                eta={etaText(eta)}
              />
            </a>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** 「1,000万まで あと12.5万」 and the estimate under it. */
function Goal({
  target,
  rest,
  eta,
  className,
}: {
  target: string;
  rest: string;
  eta: string | null;
  className?: string;
}) {
  return (
    <span className={className}>
      <span className="block text-[13px]">
        <span className="font-light text-[17px] text-accent md:text-[22px]">{target}</span>
        {rest}
      </span>
      {eta ? <span className="block text-[12px] text-muted">{eta}</span> : null}
    </span>
  );
}

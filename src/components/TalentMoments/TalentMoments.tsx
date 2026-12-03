import type { TalentMoment, TalentMomentsLabels } from '@/domain/talent/moments';
import type { Locale } from '@/i18n/config';
import { fillTemplate } from '@/utils/template';

import { type MomentFilter, type MomentRow, MomentsList } from './MomentsList';

/**
 * 盛り上がった動画 (#387) — the talent page's one list of standout moments: days a video's
 * comments rose far above usual, and records (most viewed, most likes and comments per view, Nth stream of a
 * game), newest first, each with its thumbnail. Replaces the Time Machine, the Trophy Case
 * and the most-loved upload.
 *
 * The rows come from `buildTalentMoments`; this formats the dates on the server and hands
 * the filter chips and the 「すべて見る」 expansion to the {@link MomentsList} client island.
 * Thumbnails come from the video id (no YouTube API).
 *
 * The page wraps it in its `<section id="moments">` (`PageSection`), so the table of
 * contents can link to it while it streams in; this renders no section of its own.
 */
export interface TalentMomentsProps {
  moments: TalentMoment[];
  labels: TalentMomentsLabels;
  locale: Locale;
  /** For the share text on record rows. */
  talentName: string;
  /** Start on another filter — for stories. */
  initialFilter?: MomentFilter;
}

function formatDate(iso: string, locale: Locale): string | null {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  // Japan time, so a day never moves with the server's zone (hololive's audience is mostly in Japan).
  return new Intl.DateTimeFormat(locale, {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'Asia/Tokyo',
  }).format(date);
}

function toRow(moment: TalentMoment, labels: TalentMomentsLabels, locale: Locale): MomentRow {
  const date = (moment.date && formatDate(moment.date, locale)) || labels.noDate;
  // The template ends in {kind}, which is drawn in the talent's colour, so only the part
  // before it is filled here.
  const [lead] = labels.dateKind.split('{kind}');
  return {
    key: moment.key,
    kind: moment.kind,
    // No kind (#395): the date alone, without the separator.
    dateLead: moment.kind ? fillTemplate(lead, { date }) : date,
    kindText: moment.kind ? labels.filters[moment.kind] : '',
    title: moment.title,
    videoId: moment.videoId,
    value: moment.value,
    note: moment.note,
    // Only a milestone has a share card of its own (`?m=<kind>`). The engagement
    // record has none, so its link would preview a different video.
    shareable: moment.kind === 'record' && moment.milestoneKind !== null,
    milestoneKind: moment.milestoneKind,
  };
}

export function TalentMoments({
  moments,
  labels,
  locale,
  talentName,
  initialFilter,
}: TalentMomentsProps) {
  return (
    <div data-testid="talent-moments">
      <h2
        id="moments-heading"
        className="font-light text-[28px] leading-[1.3] tracking-[-0.03em] lg:text-4xl"
      >
        {labels.heading}
      </h2>
      <p className="mt-1.5 text-[13px] text-muted sm:mt-2 sm:text-sm">{labels.note}</p>
      {moments.length === 0 ? (
        <p className="mt-4 text-sm text-muted" data-testid="talent-moments-empty">
          {labels.empty}
        </p>
      ) : (
        <MomentsList
          rows={moments.map((m) => toRow(m, labels, locale))}
          labels={labels}
          talentName={talentName}
          initialFilter={initialFilter}
        />
      )}
    </div>
  );
}

import { connection } from 'next/server';

import { ActivityHeatmap } from '@/components/ActivityHeatmap/ActivityHeatmap';
import { AirtimeLeaderboard } from '@/components/AirtimeLeaderboard/AirtimeLeaderboard';
import { GradientBackdrop } from '@/components/Backdrop/GradientBackdrop';
import { CelebrationCalendar } from '@/components/CelebrationCalendar/CelebrationCalendar';
import { FandomPulse } from '@/components/FandomPulse/FandomPulse';
import {
  type NearMilestoneVideo,
  NearMilestoneVideos,
} from '@/components/NearMilestoneVideos/NearMilestoneVideos';
import {
  type ComebackVideoRow,
  type RisingVideoRow,
  RisingVideos,
} from '@/components/RisingVideos/RisingVideos';
import { TALENT_PICTURES } from '@/data/talent-pictures';
import {
  getAirtimeTotals,
  getAnalyticsSnapshots,
  getComebacks,
  getFandomPulse,
  getNowRising,
  getPredictions,
  getTalents,
} from '@/db/queries';
import { activityHeatmapFromSnapshot } from '@/domain/analytics';
import { buildActivityHeatmap } from '@/domain/heatmap';
import { etaFromNow } from '@/domain/milestone-eta';
import { isCurrentTarget } from '@/domain/song/view-milestones';
import { airtimeLeaderboardFromTotals } from '@/domain/talent/leaderboard';
import { japanToday } from '@/domain/talent/next-celebration';
import { talentPath } from '@/domain/talent/talent-url';
import { withObjectRefs } from '@/domain/view/board-rows';
import type { Locale } from '@/i18n/config';
import { getDictionary } from '@/i18n/get-dictionary';
import { localizeTalentNames, sharedChannelNote } from '@/i18n/talent-name';
import { fillTemplate } from '@/utils/template';

const PICTURES = Object.fromEntries(
  TALENT_PICTURES.map((picture) => [
    picture.talentId,
    { videoId: picture.videoId, crop: picture.crop },
  ]),
);

/** The space between sections: 72px on phones, 120px from `md`. */
const SECTION = 'mt-[72px] md:mt-[120px]';

/**
 * The **activity** presentation of the talent collection (#419): what is happening
 * across hololive right now, as one column to read down. This week's celebrations,
 * the videos picking up (recent ones, and older ones climbing again), videos close to
 * a milestone, how fast views are growing overall, when streams start, and, closed
 * until asked for, everyone's airtime.
 *
 * Every read is light: the roster plus one precomputed snapshot row per board, which
 * the nightly job writes (#190). Client components receive only these small, bounded
 * lists, never raw stream rows. The cross-branch matrix moved to the collab view.
 *
 * The page has the title and the view switch above it (#641). It is 1080px wide, to read.
 *
 * Lived at `/analytics` until the OOUI restructure; `/analytics` now 308s to
 * `/talents?view=activity` (`docs/OOUI_MODEL.md` §3.1).
 */
export async function ActivityView({ locale }: { locale: Locale }) {
  const dict = await getDictionary(locale);
  const t = dict.activity;

  const [snapshots, airtime, nowRising, fandomPulse, comebacks, predictions, roster] =
    await Promise.all([
      getAnalyticsSnapshots(),
      getAirtimeTotals(),
      getNowRising(),
      getFandomPulse(),
      getComebacks(),
      getPredictions(),
      getTalents(),
    ]);
  // Names in the page's language, resolved here, outside the cached reads.
  const talents = localizeTalentNames(roster, locale);
  const talentsById = new Map(talents.map((talent) => [talent.id, talent]));
  // Only what the celebrations need goes to the browser.
  const celebrationTalents = talents.map(({ id, name, color, birthday, debutDate }) => ({
    id,
    name,
    color,
    birthday,
    debutDate,
  }));
  // "Today" differs per request, so it waits for one (the view already streams under
  // `<Suspense>`). Counted in Japan, and on the server, so the celebrations are in the
  // first HTML rather than filling in after load.
  await connection();
  const now = new Date();
  const today = japanToday(now);
  // Every talent named here links to their own page (UI_SPEC principle 4).
  const talentLink = { talentHref: (talentId: string) => talentPath(locale, talentId) };

  const risingRows: RisingVideoRow[] = withObjectRefs(
    nowRising.entries,
    talentsById,
    talentLink,
  ).map(({ entry, talent, video }) => ({ video, talent, viewsPerDay: entry.viewsPerDay }));
  const comebackRows: ComebackVideoRow[] = withObjectRefs(
    comebacks.entries,
    talentsById,
    talentLink,
  ).map(({ entry, talent, video }) => ({
    video,
    talent,
    viewsPerDay: entry.viewsPerDay,
    surgeRatio: entry.surgeRatio,
    ageDays: entry.ageDays,
  }));
  // The estimate stays the honest range the nightly job computed, never an exact date,
  // but counted from now rather than from the video's reading, which can be days old.
  // A video whose whole range has passed has probably got there, so it isn't shown.
  const milestoneRows: NearMilestoneVideo[] = withObjectRefs(
    predictions.entries.filter((entry) =>
      isCurrentTarget(entry.targetMilestone, entry.currentViews),
    ),
    talentsById,
    talentLink,
  )
    .flatMap(({ entry, talent, video }) => {
      const eta = etaFromNow(
        entry.etaDaysSoonest,
        entry.etaDaysLatest,
        entry.latestCapturedAt,
        now,
      );
      return eta ? [{ video, talent, targetMilestone: entry.targetMilestone, ...eta }] : [];
    })
    .sort((a, b) => a.etaDaysSoonest - b.etaDaysSoonest || a.etaDaysLatest - b.etaDaysLatest);

  // The view counts on this page come from the twice-daily metrics sweep: the date is
  // that of its newest reading, not of when the nightly job summed it. No reading, no date.
  const viewsAsOf = fandomPulse.points.at(-1)?.capturedAt ?? null;
  const intro = viewsAsOf
    ? fillTemplate(t.introAsOf, {
        date: new Intl.DateTimeFormat(locale, {
          year: 'numeric',
          month: 'long',
          day: 'numeric',
          timeZone: 'Asia/Tokyo',
        }).format(new Date(viewsAsOf)),
      })
    : t.intro;

  const airtimeEntries = airtimeLeaderboardFromTotals(talents, airtime.entries);
  // Only when both are in the list: otherwise there is nothing to explain.
  const airtimeIds = new Set(airtimeEntries.map((entry) => entry.talentId));
  const channelNote = sharedChannelNote(
    t.airtime.sharedChannel,
    roster.filter((talent) => airtimeIds.has(talent.id)),
    locale,
  );

  return (
    <div className="w-full max-w-[1080px] text-ink" data-testid="activity-view">
      <GradientBackdrop />
      <p className="mt-3.5 text-muted md:mt-3">{intro}</p>

      <CelebrationCalendar
        className="mt-14 md:mt-20"
        talents={celebrationTalents}
        referenceDate={today}
        pictures={PICTURES}
        labels={t.celebrations}
        locale={locale}
      />
      <RisingVideos
        className={SECTION}
        recent={risingRows}
        comebacks={comebackRows}
        labels={t.rising}
        locale={locale}
      />
      <NearMilestoneVideos
        className={SECTION}
        rows={milestoneRows}
        labels={t.milestones}
        locale={locale}
      />
      <FandomPulse
        className={SECTION}
        points={fandomPulse.points}
        labels={t.pulse}
        locale={locale}
      />
      {/* The precomputed `activity_heatmap` snapshot (UI_SPEC §3.4). Without one, the
          heatmap's empty state, never a derivation from `streams` (#190). */}
      <ActivityHeatmap
        className={SECTION}
        heatmap={
          snapshots.activityHeatmap
            ? activityHeatmapFromSnapshot(snapshots.activityHeatmap)
            : buildActivityHeatmap([])
        }
        computedAt={snapshots.activityHeatmap ? snapshots.computedAt : null}
        labels={t.heatmap}
        locale={locale}
      />
      <AirtimeLeaderboard
        className={SECTION}
        entries={airtimeEntries}
        channelNote={channelNote}
        sortNames={new Map(roster.map((talent) => [talent.id, talent.name]))}
        labels={t.airtime}
        locale={locale}
      />
    </div>
  );
}

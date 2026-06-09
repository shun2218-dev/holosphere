import type { Metadata } from 'next';

import { ActivityHeatmap } from '@/components/ActivityHeatmap/ActivityHeatmap';
import { AirtimeLeaderboard } from '@/components/AirtimeLeaderboard/AirtimeLeaderboard';
import { BranchMatrix } from '@/components/BranchMatrix/BranchMatrix';
import { CelebrationCalendar } from '@/components/CelebrationCalendar/CelebrationCalendar';
import { GameCategoryTrends } from '@/components/GameCategoryTrends/GameCategoryTrends';
import { InfoTooltip } from '@/components/InfoTooltip/InfoTooltip';
import { getDataset } from '@/db/queries';

export const metadata: Metadata = {
  title: 'Analytics — HoloSphere',
  description:
    'Streaming-behaviour analytics for Hololive: the activity heatmap, cross-branch collaboration matrix, airtime leaderboard, and upcoming celebrations.',
};

const cardClass = 'rounded-2xl border border-white/10 bg-white/[0.03] p-6 sm:p-8';
const headingClass = 'mb-1 text-xl font-semibold';
const subClass = 'mb-6 text-sm text-white/50';

export default async function AnalyticsPage() {
  // Reuses the same hourly-cached read as the homepage — the dashboards add no
  // new database load; every aggregation is derived in-memory from this dataset.
  const { talents, streams } = await getDataset();

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-12 bg-[#0b0b14] px-6 py-12 text-white">
      <header className="space-y-3">
        <h1 className="text-4xl font-bold tracking-tight">Analytics</h1>
        <p className="max-w-2xl text-white/60">
          A window into Hololive&apos;s streaming <em>behaviour</em> and social structure — when
          talents go live, who collaborates across branches, who logs the most airtime, and what to
          celebrate next. (These views describe activity, not audience size.)
        </p>
      </header>

      <section className="grid gap-8 lg:grid-cols-2" aria-label="Analytics dashboards">
        <article className={`${cardClass} lg:col-span-2`}>
          <div className="flex items-center gap-2">
            <h2 className={headingClass}>Live-Clock</h2>
            <InfoTooltip label="How to read the Live-Clock">
              <p className="mb-2 text-sm font-semibold text-white">When does Hololive go live?</p>
              <ul className="space-y-1.5">
                <li>Each cell is a weekday × hour-of-day slot, in JST.</li>
                <li>Darker = more streams started then (toggle to live-minutes for airtime).</li>
                <li>Hover a cell for its exact counts.</li>
              </ul>
            </InfoTooltip>
          </div>
          <p className={subClass}>Weekday × hour-of-day stream activity, in Japan Standard Time.</p>
          <ActivityHeatmap streams={streams} />
        </article>

        <article className={`${cardClass} lg:col-span-2`}>
          <div className="flex items-center gap-2">
            <h2 className={headingClass}>Game &amp; Category Trends</h2>
            <InfoTooltip label="How to read the category trends">
              <p className="mb-2 text-sm font-semibold text-white">
                How does the stream mix shift?
              </p>
              <ul className="space-y-1.5">
                <li>Each band is a stream category; band height is its share of activity.</li>
                <li>Toggle streams vs live-minutes, and the time granularity.</li>
                <li>Hover a point to read the exact per-category breakdown.</li>
              </ul>
            </InfoTooltip>
          </div>
          <p className={subClass}>
            How hololive&apos;s content mix evolves over time, stacked by stream category.
          </p>
          <GameCategoryTrends streams={streams} />
        </article>

        <article className={cardClass}>
          <div className="flex items-center gap-2">
            <h2 className={headingClass}>Cross-Branch Collabs</h2>
            <InfoTooltip label="How to read the collaboration matrix">
              <p className="mb-2 text-sm font-semibold text-white">Who collabs across branches?</p>
              <ul className="space-y-1.5">
                <li>Off-diagonal cells count collab streams bridging two branches.</li>
                <li>The dashed diagonal counts intra-branch collabs.</li>
                <li>Filter by year to see how mixing changes over time.</li>
              </ul>
            </InfoTooltip>
          </div>
          <p className={subClass}>Collab streams bridging each pair of hololive branches.</p>
          <BranchMatrix talents={talents} streams={streams} />
        </article>

        <article className={cardClass}>
          <h2 className={headingClass}>Upcoming Celebrations</h2>
          <p className={subClass}>Birthdays and debut anniversaries in the next 30 days.</p>
          <CelebrationCalendar talents={talents} />
        </article>

        <article className={`${cardClass} lg:col-span-2`}>
          <h2 className={headingClass}>Airtime Leaderboard</h2>
          <p className={subClass}>
            Talents ranked by total hosted live-minutes — the honest stand-in for popularity when
            the dataset carries no audience metrics.
          </p>
          <AirtimeLeaderboard talents={talents} streams={streams} />
        </article>
      </section>
    </main>
  );
}

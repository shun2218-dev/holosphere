import Link from 'next/link';

import { Icon } from '@/components/ui/Icon';
import { type AirtimeEntry, airtimeByBranch } from '@/domain/talent/leaderboard';
import { talentNameColor } from '@/domain/talent/talent-theme';
import { talentPath } from '@/domain/talent/talent-url';
import { BRANCH_LABELS } from '@/domain/types';
import type { Locale } from '@/i18n/config';
import type { Dictionary } from '@/i18n/types';
import { cn } from '@/utils/cn';
import { formatDuration } from '@/utils/format';
import { fillTemplate } from '@/utils/template';

export type AirtimeLeaderboardLabels = Dictionary['activity']['airtime'];

export interface AirtimeLeaderboardProps {
  /** Each talent's hosted totals, from the nightly rollup. Any order. */
  entries: readonly AirtimeEntry[];
  /** The romanized name of each talent, by id, to order by (see `airtimeByBranch`). */
  sortNames?: ReadonlyMap<string, string>;
  /** Above the list: two talents share a channel, so their hours overlap (#532). */
  channelNote?: string | null;
  labels: AirtimeLeaderboardLabels;
  locale: Locale;
  className?: string;
}

/**
 * 「全員の配信時間を見る」 (#419): everyone's total hosted airtime, closed until asked
 * for. Opened, it lists the talents by branch and in name order, with no rank: a
 * table of talents ordered by a count was the page's default before, against UI_SPEC
 * principle 1. A native `<details>`, so it works without JS.
 */
export function AirtimeLeaderboard({
  entries,
  sortNames,
  channelNote = null,
  labels,
  locale,
  className,
}: AirtimeLeaderboardProps) {
  const groups = airtimeByBranch(entries, locale, sortNames);
  const number = new Intl.NumberFormat(locale);
  const streams = (count: number) =>
    count === 1
      ? labels.streamsOne
      : fillTemplate(labels.streamsOther, { count: number.format(count) });

  return (
    <details
      className={cn('group border-line border-t pt-7', className)}
      data-testid="airtime-leaderboard"
    >
      {/* The note is part of the summary, so it is read and seen while closed. */}
      <summary className="block w-fit cursor-pointer list-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus [&::-webkit-details-marker]:hidden">
        <span className="inline-flex min-h-11 items-center gap-2 text-lg">
          <span className="underline decoration-1 underline-offset-4 group-hover:text-accent">
            {labels.summary}
          </span>
          <Icon
            name="caret-down"
            className="-rotate-90 text-muted transition-transform group-open:rotate-0 motion-reduce:transition-none"
          />
        </span>
        <span className="mt-1 block text-muted text-xs md:text-[13px]" data-testid="airtime-note">
          {labels.note}
        </span>
      </summary>

      {groups.length === 0 ? (
        <p className="mt-5 text-muted" data-testid="leaderboard-empty">
          {labels.empty}
        </p>
      ) : (
        <div className="mt-6 flex flex-col gap-8">
          {channelNote ? (
            <p className="text-muted text-xs md:text-[13px]" data-testid="airtime-channel-note">
              {channelNote}
            </p>
          ) : null}
          {groups.map((group) => (
            <section key={group.branch} aria-labelledby={`airtime-${group.branch}`}>
              <h3 id={`airtime-${group.branch}`} className="font-light text-2xl tracking-[-0.02em]">
                {BRANCH_LABELS[group.branch]}
              </h3>
              <ul className="mt-2 grid gap-x-8 sm:grid-cols-2 lg:grid-cols-3">
                {group.entries.map((entry) => (
                  <li
                    key={entry.talentId}
                    className="border-line border-t"
                    data-testid={`leaderboard-row-${entry.talentId}`}
                  >
                    <Link
                      href={talentPath(locale, entry.talentId)}
                      data-testid={`leaderboard-link-${entry.talentId}`}
                      className="group/row flex min-h-11 items-baseline justify-between gap-3 py-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus"
                    >
                      <span
                        className="min-w-0 break-keep [overflow-wrap:anywhere] group-hover/row:underline"
                        style={{ color: talentNameColor(entry.color) ?? undefined }}
                      >
                        {entry.name}
                      </span>
                      <span className="shrink-0 text-muted text-sm tabular-nums">
                        {formatDuration(entry.liveMinutes, locale)}
                        {labels.separator}
                        {streams(entry.streamCount)}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </details>
  );
}

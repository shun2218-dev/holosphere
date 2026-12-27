import Link from 'next/link';

import { JAPAN_TIME_ZONE } from '@/domain/japan-year';
import { type TalentDirection as Direction, sharePercent } from '@/domain/talent/direction';
import type { Locale } from '@/i18n/config';
import { joinSentences, sentenceGap } from '@/i18n/sentences';
import type { Dictionary } from '@/i18n/types';
import { cn } from '@/utils/cn';
import { fillTemplate } from '@/utils/template';

export type TalentDirectionLabels = Dictionary['talent']['direction'];

export interface TalentDirectionProps {
  /** Null when no year has enough videos to describe: one line says so (#529). */
  direction: Direction | null;
  locale: Locale;
  labels: TalentDirectionLabels;
  /** The activity view of `/talents`, across every talent. Left out when absent. */
  activityHref?: string;
}

const HEADING = 'font-light text-[26px] leading-[1.4] tracking-[-0.03em] md:text-4xl';

/**
 * Each kind's share of a talent's own videos in the last year shown, beside their own past.
 * Nobody else's numbers appear. Every chart has its own scale, and says so.
 */
export function TalentDirection({ direction, locale, labels, activityHref }: TalentDirectionProps) {
  if (!direction) {
    return (
      <section aria-labelledby="talent-direction" data-testid="talent-direction">
        <h2 id="talent-direction" className={HEADING}>
          {labels.headingEmpty}
        </h2>
        <p className="mt-4 text-muted text-sm" data-testid="talent-direction-empty">
          {labels.empty}
        </p>
      </section>
    );
  }
  const { years, latestAt, rows, highest } = direction;
  const latestYear = years[years.length - 1];
  const percent = sharePercent(locale);
  // Only a few years stay narrow, with the labels still under their bars.
  const maxWidth = years.length * 37;
  const hasGap = rows.some((row) => row.shares.includes(null));
  const hasZero = rows.some((row) => row.shares.includes(0));
  // Japan time, like the years themselves (#309).
  const until = new Intl.DateTimeFormat(locale, {
    month: 'long',
    day: 'numeric',
    timeZone: JAPAN_TIME_ZONE,
  }).format(new Date(latestAt));

  return (
    <section aria-labelledby="talent-direction" data-testid="talent-direction">
      <h2 id="talent-direction" className={HEADING}>
        {highest
          ? fillTemplate(labels.highest, {
              year: latestYear,
              group: labels.groups[highest.group],
              since: highest.since,
            })
          : fillTemplate(labels.heading, { year: latestYear })}
      </h2>
      {/* With the heading, which may compare part of a year with whole years. */}
      <p className="mt-2 text-muted text-sm" data-testid="direction-until">
        {fillTemplate(labels.until, { year: latestYear, date: until })}
      </p>
      <div className="mt-7 grid grid-cols-2 gap-x-7 gap-y-8 md:grid-cols-3 lg:grid-cols-5">
        {rows.map(({ group, shares, max }) => {
          const now = shares[shares.length - 1];
          const previous = shares[shares.length - 2];
          const say = years
            .map((year, i) => {
              const share = shares[i];
              return share === null
                ? fillTemplate(labels.pointGap, { year })
                : fillTemplate(labels.point, { year, share: `${percent.format(share)}%` });
            })
            .join(labels.separator);
          return (
            <figure key={group} data-testid={`direction-${group}`}>
              <figcaption>
                <span className="block">{labels.groups[group]}</span>
                <span className="block font-light text-[44px] leading-[1.2] tracking-[-0.04em] tabular-nums">
                  {now === null ? (
                    '—'
                  ) : (
                    <>
                      {percent.format(now)}
                      <span className="text-xl">%</span>
                    </>
                  )}
                </span>
                <span className="block min-h-5 text-[13px] text-muted tabular-nums">
                  {previous != null
                    ? fillTemplate(labels.previous, {
                        year: latestYear - 1,
                        share: percent.format(previous),
                      })
                    : null}
                </span>
              </figcaption>
              <div
                role="img"
                aria-label={`${labels.groups[group]}: ${say}`}
                className="mt-3.5 flex h-[72px] items-end gap-[5px]"
                style={{ maxWidth }}
              >
                {years.map((year, i) => {
                  const share = shares[i];
                  const isLatest = year === latestYear;
                  return (
                    <span
                      key={year}
                      className="flex h-full min-w-0 flex-1 items-end justify-center"
                      data-testid={`direction-year-${year}`}
                    >
                      {/* 0% is a ring, so it can't pass for a small share or an empty year. */}
                      {share === 0 ? (
                        <span
                          className={cn(
                            'size-1.5 rounded-full border',
                            isLatest ? 'border-accent' : 'border-white/[0.42]',
                          )}
                        />
                      ) : null}
                      {share !== null && share > 0 ? (
                        <span
                          className={cn(
                            'min-h-0.5 w-full rounded-sm',
                            isLatest ? 'bg-accent' : 'bg-white/[0.42]',
                          )}
                          style={{ height: `${(share / max) * 100}%` }}
                        />
                      ) : null}
                    </span>
                  );
                })}
              </div>
              <div
                aria-hidden="true"
                className="mt-1 flex justify-between text-muted text-xs tabular-nums"
                style={{ maxWidth }}
              >
                <span>{years[0]}</span>
                {years.length > 1 ? <span>{latestYear}</span> : null}
              </div>
            </figure>
          );
        })}
      </div>
      <p className="mt-5 text-pretty text-[13px] text-muted" data-testid="direction-note">
        {joinSentences(locale, labels.note, hasZero && labels.zero, hasGap && labels.gap)}
        {activityHref ? (
          <>
            {sentenceGap(locale)}
            <Link
              href={activityHref}
              data-testid="direction-activity"
              // 44px tall, to touch.
              className="ml-1 inline-flex min-h-11 items-center text-ink underline decoration-1 underline-offset-4 hover:text-accent"
            >
              {labels.activityLink}
            </Link>
          </>
        ) : null}
      </p>
    </section>
  );
}

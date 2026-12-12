import Link from 'next/link';

import type { TopEngagementTags } from '@/domain/analytics';
import { JAPAN_TIME_ZONE } from '@/domain/japan-year';
import { tagPath } from '@/domain/tag/tag-url';
import type { Locale } from '@/i18n/config';
import type { Dictionary } from '@/i18n/types';
import { fillTemplate } from '@/utils/template';

export type EngagementByTagLabels = Dictionary['engagementByTag'];

export interface EngagementByTagProps extends TopEngagementTags {
  /** ISO compute time of the snapshot, surfaced as "as of …". */
  computedAt: string | null;
  locale: Locale;
  labels: EngagementByTagLabels;
}

/**
 * The tags with the highest **median engagement density** (UI_SPEC §3.5), as large
 * links to each tag's page. A plain Server Component that keeps the snapshot's order.
 *
 * No-shaming guardrail (principle 1 / R1): it orders **tags, never talents**, and
 * says so. It shows the **normalized** density, `(likes + comments) / views`, never
 * raw counts, with how many streams each one is based on and the smallest number
 * a tag needs.
 *
 * The numbers go below the name from `md`, and under 360px, where sharing a row
 * would split words.
 */
export function EngagementByTag({
  tags,
  minSampleSize,
  computedAt,
  locale,
  labels,
}: EngagementByTagProps) {
  const percent = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 1 });
  const number = new Intl.NumberFormat(locale);
  const notes = [
    labels.counted,
    minSampleSize > 0 && fillTemplate(labels.minSampleNote, { min: number.format(minSampleSize) }),
    labels.namesNote,
    computedAt &&
      fillTemplate(labels.dataAsOf, {
        date: new Intl.DateTimeFormat(locale, {
          year: 'numeric',
          month: 'short',
          day: 'numeric',
          timeZone: JAPAN_TIME_ZONE,
        }).format(new Date(computedAt)),
      }),
  ].filter(Boolean);

  return (
    <section aria-labelledby="engagement-by-tag" data-testid="engagement-by-tag">
      <h2 id="engagement-by-tag" className="font-light text-2xl leading-normal tracking-[-0.02em]">
        {tags.length === 0
          ? labels.headingNone
          : tags.length === 1
            ? labels.headingOne
            : fillTemplate(labels.headingOther, { count: number.format(tags.length) })}
      </h2>

      {tags.length === 0 ? (
        <p className="mt-4 text-muted" data-testid="engagement-empty">
          {labels.empty}
        </p>
      ) : (
        <>
          <p className="mt-1 text-[13px] text-muted">{labels.sub}</p>
          <ul
            className="mt-3 flex flex-col tabular-nums md:mt-7 md:flex-row md:flex-wrap md:gap-x-12 md:gap-y-6"
            data-testid="engagement-tags"
          >
            {tags.map(({ tag, medianDensity, sampleSize }) => (
              <li key={tag} className="min-w-0 max-w-full">
                <Link
                  href={tagPath(locale, tag)}
                  data-testid={`engagement-tag-${tag}`}
                  className="group block py-[9px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus min-[360px]:max-md:flex min-[360px]:max-md:items-baseline min-[360px]:max-md:justify-between min-[360px]:max-md:gap-x-5 md:py-0 md:focus-visible:outline-offset-4"
                >
                  <span className="block min-w-0 font-light text-[22px] text-accent leading-[1.3] tracking-[-0.03em] underline decoration-1 decoration-accent/45 underline-offset-[0.2em] [overflow-wrap:anywhere] group-hover:decoration-accent md:text-[44px]">
                    {tag}
                  </span>{' '}
                  <span className="block shrink-0 text-muted text-sm md:mt-0.5">
                    <span className="text-ink">{percent.format(medianDensity)}</span>
                    {labels.separator}
                    {sampleSize === 1
                      ? labels.streamOne
                      : fillTemplate(labels.streamOther, { count: number.format(sampleSize) })}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <p className="mt-7 text-[13px] text-muted" data-testid="engagement-notes">
            {notes.join(locale === 'ja' ? '' : ' ')}
          </p>
        </>
      )}
    </section>
  );
}

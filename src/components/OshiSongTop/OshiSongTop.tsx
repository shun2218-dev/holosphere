import type { Locale } from '@/i18n/config';
import type { Dictionary } from '@/i18n/types';
import { cn } from '@/utils/cn';
import { fillTemplate } from '@/utils/template';

/**
 * "Their most played songs" (A3, issue #157) — the ONE section in the music
 * pages where rank numbers are allowed (hard gate G2): a talent's top music
 * videos measured **only against their own catalog**. A pure Server Component;
 * zero client JS.
 *
 * Guardrails, mirrored from the `buildOshiTop` builder:
 *   - No other talent's name or number appears anywhere in this section; the
 *     sub-line states the own-history basis explicitly.
 *   - A hidden view count is never ranked — those rows render at the tail with
 *     "—" instead of a rank (absence is not zero, hard gate G8).
 *   - The empty state is encouraging, never a deficit (hard gate G4).
 */
export type OshiSongTopLabels = Dictionary['music']['oshiTop'];

/** One prebuilt row — derived on the page from `buildOshiTop`, never raw rows. */
export interface OshiSongTopRow {
  videoId: string;
  title: string;
  /** ISO-8601 datetime the video went live. */
  startedAt: string;
  /** 1-based rank within the talent's own catalog; null = views hidden. */
  rank: number | null;
  viewCount: number | null;
}

export interface OshiSongTopProps {
  /** Locale-resolved talent display name (used in copy only — no comparisons). */
  talentName: string;
  /** Talent brand color (hex) — tints the rank marker. */
  talentColor: string;
  rows: OshiSongTopRow[];
  /** Locale-resolved strings. Defaults to English so the component stands alone. */
  labels?: OshiSongTopLabels;
  /** Active locale — drives `Intl` number/date formatting. */
  locale?: Locale;
  className?: string;
}

export const DEFAULT_LABELS: OshiSongTopLabels = {
  heading: 'Their most played songs',
  sub: "Ranked only against {name}'s own songs — nobody else's numbers appear here.",
  listAria: "{name}'s most viewed music videos",
  rank: '#{rank}',
  views: '{count} views',
  viewsHidden: 'view count not published',
  empty: 'No music videos yet — when {name} sings, their story starts here.',
};

const YOUTUBE_WATCH = 'https://www.youtube.com/watch?v=';

function formatCount(value: number, locale: Locale): string {
  return new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 1 }).format(
    value,
  );
}

function formatDate(iso: string, locale: Locale): string {
  return new Intl.DateTimeFormat(locale, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(new Date(iso));
}

export function OshiSongTop({
  talentName,
  talentColor,
  rows,
  labels = DEFAULT_LABELS,
  locale = 'en',
  className,
}: OshiSongTopProps) {
  return (
    <section className={cn('flex flex-col gap-3', className)} data-testid="oshi-song-top">
      <div>
        <h2 className="text-lg font-semibold text-white/90">{labels.heading}</h2>
        <p className="text-xs text-white/45">{fillTemplate(labels.sub, { name: talentName })}</p>
      </div>

      {rows.length === 0 ? (
        <p
          className="rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-6 text-center text-sm text-white/55"
          data-testid="oshi-song-top-empty"
        >
          {fillTemplate(labels.empty, { name: talentName })}
        </p>
      ) : (
        <ol
          aria-label={fillTemplate(labels.listAria, { name: talentName })}
          className="divide-y divide-white/5 rounded-2xl border border-white/10 bg-white/[0.03]"
        >
          {rows.map((row) => (
            <li key={row.videoId}>
              <a
                href={`${YOUTUBE_WATCH}${row.videoId}`}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-3 px-4 py-2.5 transition hover:bg-white/[0.04] motion-reduce:transition-none"
                data-testid={`oshi-song-${row.videoId}`}
              >
                <span
                  className="w-8 shrink-0 text-right font-semibold tabular-nums"
                  style={{ color: talentColor }}
                  data-testid={`oshi-song-rank-${row.videoId}`}
                >
                  {row.rank === null ? (
                    <>
                      <span aria-hidden="true">—</span>
                      <span className="sr-only">{labels.viewsHidden}</span>
                    </>
                  ) : (
                    fillTemplate(labels.rank, { rank: row.rank })
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="line-clamp-1 text-sm text-white/90">{row.title}</span>
                  <span className="text-xs text-white/40">{formatDate(row.startedAt, locale)}</span>
                </span>
                <span className="shrink-0 text-xs tabular-nums text-white/55">
                  {row.viewCount === null ? (
                    <>
                      <span aria-hidden="true">—</span>
                      <span className="sr-only">{labels.viewsHidden}</span>
                    </>
                  ) : (
                    fillTemplate(labels.views, { count: formatCount(row.viewCount, locale) })
                  )}
                </span>
              </a>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

import Link from 'next/link';

import { Icon, type IconName } from '@/components/ui/Icon';
import { cn } from '@/utils/cn';

/**
 * "Song ranking" board (epic #153, issue #159) — one presentational section that powers **both**
 * `/music` discovery boards: **Now Rising: Music** (songs gaining views fastest) and **歌い継がれた曲 /
 * Passed down** (songs the roster keeps re-singing). A pure Server Component; zero client JS.
 *
 * No-shaming by construction (hard gate G3): the component ranks **songs, never talents**. It shows
 * no numeric rank badge at all — the order plus each row's metric carries the signal — and any singer
 * enumeration handed in via `detail` is plain, un-ranked text. The page builds every string (metric,
 * detail, notes) so all copy is localized upstream and this stays a thin renderer.
 *
 *   - Each row's title links to the song's hub (`/music/songs/[key]`), so a listener is one tap from
 *     the song and a second from a version to play (Persona P2's "play within 3 taps").
 *   - The `since` note ("tracking since …") and the `dataAsOf` note ("data as of …") render only when
 *     provided — the truthful-data provenance the young history window needs.
 *   - The empty state is encouraging, never a deficit (hard gate G4).
 */

/** One row — a song plus a prebuilt, already-localized metric (and optional detail). No rank. */
export interface SongRankingRow {
  /** Canonical song key — the React key + hub target identity. */
  songKey: string;
  /** Display title (the actual spelling, never the lossy key). */
  displayName: string;
  /** Href to the song hub (`songHubHref(locale, songKey)`), built by the page. */
  href: string;
  /**
   * Primary metric line, prebuilt + localized by the page — e.g. "66K views · 5 versions"
   * (rising) or "12 versions · 8 singers" (passed down). Text only: a decorative glyph
   * belongs in {@link SongRankingRow.metricIcon}, never concatenated into a translated
   * string (issue #234).
   */
  metric: string;
  /**
   * Optional decorative icon shown before {@link SongRankingRow.metric} — e.g. a
   * `caret-up` on the rising board. `aria-hidden` like every Icon; the metric text
   * carries the meaning.
   */
  metricIcon?: IconName;
  /**
   * Optional secondary line — e.g. the passed-down board's singers in first-sung order ("Pekora,
   * Marine, Noel +5"). Plain text, never ranked.
   */
  detail?: string;
}

export interface SongRankingCardProps {
  /** Section heading (localized by the page). */
  heading: string;
  /** Optional framing sub-line stating the board's basis. */
  sub?: string;
  rows: SongRankingRow[];
  /** Encouraging empty-state copy shown when there are no rows (hard gate G4). */
  emptyText: string;
  /** "Tracking since …" provenance note; omitted when null/undefined. */
  since?: string | null;
  /** "Data as of …" provenance note; omitted when null/undefined. */
  dataAsOf?: string | null;
  /** Accessible label for the ordered list. */
  listAria?: string;
  /**
   * Show only this many rows below the `sm` breakpoint; the rest reveal at `sm`+ (mobile 3 /
   * desktop 5, issue #159). Zero-JS — a CSS `hidden sm:block` on the overflow rows. Omit to show all.
   */
  mobileVisible?: number;
  /**
   * Test-id / DOM scope for this instance, so the two boards on one page are addressable
   * independently (e.g. `music-rising` vs `music-passed-down`). Defaults to `song-ranking`.
   */
  testId?: string;
  className?: string;
}

export function SongRankingCard({
  heading,
  sub,
  rows,
  emptyText,
  since,
  dataAsOf,
  listAria,
  mobileVisible,
  testId = 'song-ranking',
  className,
}: SongRankingCardProps) {
  return (
    <section className={cn('flex flex-col gap-3', className)} data-testid={testId}>
      <div>
        <h2 className="font-semibold text-lg text-white/90">{heading}</h2>
        {sub && <p className="text-white/45 text-xs">{sub}</p>}
      </div>

      {rows.length === 0 ? (
        <p
          className="rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-6 text-center text-sm text-white/55"
          data-testid={`${testId}-empty`}
        >
          {emptyText}
        </p>
      ) : (
        <ol
          aria-label={listAria}
          className="divide-y divide-white/5 rounded-2xl border border-white/10 bg-white/[0.03]"
        >
          {rows.map((row, i) => (
            <li
              key={row.songKey}
              className={cn(
                'px-4 py-2.5',
                mobileVisible !== undefined && i >= mobileVisible && 'hidden sm:block',
              )}
              data-testid={`${testId}-row-${row.songKey}`}
            >
              <Link
                href={row.href}
                className="group flex flex-col gap-0.5"
                data-testid={`${testId}-link-${row.songKey}`}
              >
                <span className="flex items-baseline justify-between gap-3">
                  <span className="line-clamp-1 font-medium text-sm text-white/90 group-hover:text-white group-hover:underline">
                    {row.displayName}
                  </span>
                  <span
                    className="inline-flex shrink-0 items-center gap-0.5 text-fuchsia-300 text-xs tabular-nums"
                    data-testid={`${testId}-metric-${row.songKey}`}
                  >
                    {row.metricIcon && <Icon name={row.metricIcon} />}
                    {row.metric}
                  </span>
                </span>
                {row.detail && (
                  <span
                    className="line-clamp-1 text-white/45 text-xs"
                    data-testid={`${testId}-detail-${row.songKey}`}
                  >
                    {row.detail}
                  </span>
                )}
              </Link>
            </li>
          ))}
        </ol>
      )}

      {(since || dataAsOf) && (
        <div className="flex flex-col gap-0.5 text-white/40 text-xs">
          {since && <p data-testid={`${testId}-since`}>{since}</p>}
          {dataAsOf && <p data-testid={`${testId}-as-of`}>{dataAsOf}</p>}
        </div>
      )}
    </section>
  );
}

'use client';

import Link from 'next/link';
import { useState } from 'react';

import type { AirtimeEntry } from '@/domain/talent/leaderboard';
import { talentPath, talentPathBare } from '@/domain/talent/talent-url';
import type { Locale } from '@/i18n/config';

export interface AirtimeLeaderboardProps {
  /**
   * Prebuilt ranking from `buildAirtimeLeaderboard`, computed on the server —
   * the raw stream rows must never cross into the client payload (at ~70k
   * streams they once bloated the page by tens of MB); the ranking is one row
   * per talent.
   */
  entries: AirtimeEntry[];
  /**
   * Active locale, so each link keeps the language the visitor is reading in.
   * Omitted (Storybook, tests) the links fall back to the locale-less path and
   * let the proxy re-negotiate — which can bounce a `ja` reader to `en` when no
   * locale cookie is set, so pages should always pass it.
   *
   * A `Locale` rather than an href builder: this is a Client Component, and a
   * function prop cannot cross the server/client boundary. Only `next build`
   * catches that — it prerenders; the dev server and the unit tests do not.
   */
  lang?: Locale;
  /** How many rows to show before the "show all" toggle. */
  defaultLimit?: number;
  className?: string;
}

function formatMinutes(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (h === 0) return `${m}m`;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

/**
 * Airtime leaderboard — ranks talents by total *hosted* live-minutes (the honest
 * stand-in for "popularity" when the dataset has no audience metrics). Bars are
 * decorative; every value is also printed as text, so the ordered list is fully
 * accessible without a separate data table.
 */
export function AirtimeLeaderboard({
  entries: all,
  lang,
  defaultLimit = 15,
  className,
}: AirtimeLeaderboardProps) {
  const talentHref = (talentId: string): string =>
    lang ? talentPath(lang, talentId) : talentPathBare(talentId);
  const [showAll, setShowAll] = useState(false);

  const entries = showAll ? all : all.slice(0, defaultLimit);
  // Entries are sorted descending, so the first is the maximum.
  const maxMinutes = entries.length > 0 ? entries[0].liveMinutes : 0;

  if (entries.length === 0) {
    return (
      <figure className={className} data-testid="airtime-leaderboard">
        <p className="py-8 text-center text-sm text-white/50" data-testid="leaderboard-empty">
          No airtime to display yet.
        </p>
      </figure>
    );
  }

  return (
    <figure className={className} data-testid="airtime-leaderboard">
      {all.length > defaultLimit && (
        <div className="mb-4">
          <button
            type="button"
            onClick={() => setShowAll((v) => !v)}
            aria-expanded={showAll}
            data-testid="leaderboard-toggle"
            className="rounded-full bg-white/10 px-3 py-1 text-sm text-white/70 transition hover:bg-white/20"
          >
            {showAll ? `Show top ${defaultLimit}` : `Show all ${all.length}`}
          </button>
        </div>
      )}

      <ol
        className="flex flex-col gap-2"
        aria-label="Airtime leaderboard, ranked by total hosted live-minutes"
      >
        {entries.map((entry, i) => (
          <li
            key={entry.talentId}
            className="flex items-center gap-2 sm:gap-3"
            data-testid={`leaderboard-row-${entry.talentId}`}
          >
            <span className="w-5 shrink-0 text-right text-xs tabular-nums text-white/40">
              {i + 1}
            </span>
            <span
              aria-hidden="true"
              className="h-2.5 w-2.5 shrink-0 rounded-full"
              style={{ backgroundColor: entry.color }}
            />
            <Link
              href={talentHref(entry.talentId)}
              data-testid={`leaderboard-link-${entry.talentId}`}
              className="w-20 shrink-0 truncate rounded text-sm text-white/90 transition hover:text-white hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-fuchsia-400 sm:w-28"
              title={entry.name}
              aria-label={`View ${entry.name}'s analytics`}
            >
              {entry.name}
            </Link>
            <span className="relative h-5 flex-1 overflow-hidden rounded bg-white/[0.06]">
              <span
                className="absolute inset-y-0 left-0 rounded"
                style={{
                  width: `${maxMinutes === 0 ? 0 : (entry.liveMinutes / maxMinutes) * 100}%`,
                  backgroundColor: entry.color,
                  opacity: 0.85,
                }}
              />
            </span>
            <span className="w-28 shrink-0 text-right text-xs tabular-nums text-white/70">
              {formatMinutes(entry.liveMinutes)} · {entry.streamCount} streams
            </span>
          </li>
        ))}
      </ol>
    </figure>
  );
}

import Link from 'next/link';

import { Icon } from '@/components/ui/Icon';
import type { Locale } from '@/i18n/config';
import type { Dictionary } from '@/i18n/types';
import { cn } from '@/utils/cn';
import { fillTemplate } from '@/utils/template';

/**
 * Music teaser card (epic #153, issue #159) — a small cross-navigation card on the analytics oshi
 * page that points single-oshi fans (Persona P1) into the music surface. A pure Server Component; the
 * whole card is one link to `/music/talents/[id]`.
 *
 * Its data is a **light** read (`getTalentMusicTeaser` — a `count(*)` + one latest row, both indexed),
 * so it honors the oshi page's lean-payload rule: it never adds a heavy per-talent query. The page
 * omits the card entirely when the talent has hosted no music, so this component always renders with a
 * positive count.
 */
export type MusicTeaserLabels = Dictionary['talent']['musicTeaser'];

export interface MusicTeaserCardProps {
  /** Href to the talent's music page (`musicTalentPath(locale, id)`), built by the page. */
  href: string;
  /** Locale-resolved talent display name (copy only — no comparison). */
  talentName: string;
  /** How many `cover`/`original` videos the talent has hosted (always ≥ 1 here). */
  count: number;
  /** The talent's most recent hosted music video, or `null`. */
  latest?: { title: string; startedAt: string } | null;
  /** Talent brand color (hex) — a subtle accent. */
  talentColor?: string;
  /** Locale-resolved strings. Defaults to English so the component stands alone. */
  labels?: MusicTeaserLabels;
  /** Active locale — drives `Intl` number/date formatting. */
  locale?: Locale;
  className?: string;
}

export const DEFAULT_LABELS: MusicTeaserLabels = {
  heading: 'Music',
  songsSung: 'songs sung',
  latest: 'Latest',
  cta: 'See all their music',
};

const ACCENT = '#e879f9'; // fuchsia-400

function formatDate(iso: string, locale: Locale): string {
  return new Intl.DateTimeFormat(locale, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(new Date(iso));
}

export function MusicTeaserCard({
  href,
  talentName,
  count,
  latest,
  talentColor = ACCENT,
  labels = DEFAULT_LABELS,
  locale = 'en',
  className,
}: MusicTeaserCardProps) {
  return (
    <Link
      href={href}
      data-testid="music-teaser"
      className={cn(
        'group flex flex-col gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-5 transition hover:border-white/20 hover:bg-white/[0.05] motion-reduce:transition-none',
        className,
      )}
    >
      <span className="flex items-center gap-2 font-semibold text-sm text-white/90">
        <span
          aria-hidden="true"
          className="inline-block h-2.5 w-2.5 shrink-0 rounded-full"
          style={{ backgroundColor: talentColor }}
        />
        {fillTemplate(labels.heading, { name: talentName })}
      </span>

      <span className="flex items-baseline gap-2">
        <span
          className="font-bold text-3xl tabular-nums text-white"
          data-testid="music-teaser-count"
        >
          {new Intl.NumberFormat(locale).format(count)}
        </span>
        <span className="text-sm text-white/55">{labels.songsSung}</span>
      </span>

      {latest && (
        <span className="text-xs text-white/50" data-testid="music-teaser-latest">
          <span className="text-white/40">{labels.latest}: </span>
          <span className="text-white/70">{latest.title}</span>
          <span aria-hidden="true"> · </span>
          {formatDate(latest.startedAt, locale)}
        </span>
      )}

      <span className="mt-auto inline-flex items-center gap-1 font-medium text-fuchsia-300 text-sm group-hover:text-fuchsia-200">
        {labels.cta}
        <Icon name="arrow-right" className="h-4 w-4" />
      </span>
    </Link>
  );
}

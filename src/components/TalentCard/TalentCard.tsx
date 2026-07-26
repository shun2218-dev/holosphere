import Link from 'next/link';
import { Badge } from '@/components/ui/Badge';
import { Icon } from '@/components/ui/Icon';
import type { BranchId, GenerationId } from '@/domain/types';
import { BRANCH_LABELS, GENERATION_LABELS } from '@/domain/types';
import type { Locale } from '@/i18n/config';
import type { Dictionary } from '@/i18n/types';
import { cn } from '@/utils/cn';

/**
 * One talent's card in the `/talents` directory (epic #222, issue #224). A pure
 * Server Component — no client JS.
 *
 * Deliberately carries **no metric**: the directory is a finding aid, not a
 * leaderboard (UI_SPEC's no-shaming rule), so the card shows identity (brand
 * color, name, branch/unit, debut) and two destinations, never a number that
 * invites comparison.
 *
 * Link structure: the name is the card's single stretched link (the
 * `after:absolute` overlay makes the whole surface a pointer target while
 * keeping one accessible link), and the music link sits above the overlay via
 * `relative z-10` so it stays independently clickable. Nested `<a>` would be
 * invalid HTML, which is why the card itself is not a link.
 */
export type TalentCardLabels = Dictionary['talents']['card'];

export interface TalentCardData {
  id: string;
  /** Locale-resolved display name. */
  name: string;
  generation: GenerationId;
  branch: BranchId;
  /** ISO-8601 (YYYY-MM-DD). */
  debutDate: string;
  /** Brand / oshi-mark color (hex). */
  color: string;
}

export interface TalentCardProps {
  talent: TalentCardData;
  /** Href to the talent's detail page (`talentPath`), built by the page. */
  href: string;
  /** Href to the talent's music page (`musicTalentPath`), built by the page. */
  musicHref: string;
  /** Locale-resolved strings. Defaults to English so the component stands alone. */
  labels?: TalentCardLabels;
  /** Active locale — drives `Intl` date formatting. */
  locale?: Locale;
  className?: string;
}

export const DEFAULT_LABELS: TalentCardLabels = {
  debuted: 'Debuted {date}',
  musicLink: 'Music',
  musicLinkAria: "{name}'s music",
};

/** Debut date in the active locale; the raw ISO string is kept for `<time>`. */
function formatDebut(iso: string, locale: Locale): string {
  const date = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat(locale, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

export function TalentCard({
  talent,
  href,
  musicHref,
  labels = DEFAULT_LABELS,
  locale = 'en',
  className,
}: TalentCardProps) {
  return (
    <article
      data-testid={`talent-card-${talent.id}`}
      className={cn(
        'group relative flex flex-col gap-3 overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03] p-4 transition hover:border-white/20 hover:bg-white/[0.05] motion-reduce:transition-none',
        className,
      )}
    >
      {/* Brand-color spine — identity, not a value bar: fixed size for everyone. */}
      <span
        aria-hidden="true"
        className="absolute inset-y-0 left-0 w-1"
        style={{ backgroundColor: talent.color }}
      />

      <div className="flex items-start gap-3 pl-2">
        <span
          aria-hidden="true"
          className="mt-0.5 h-9 w-9 shrink-0 rounded-full ring-2 ring-white/15"
          style={{ backgroundColor: talent.color }}
        />
        <div className="flex min-w-0 flex-col gap-1">
          <h3 className="truncate font-semibold text-base text-white/90">
            {/* Stretched link: the after-overlay makes the whole card the pointer
                target while this stays the card's single accessible link. */}
            <Link
              href={href}
              data-testid={`talent-card-link-${talent.id}`}
              className="rounded after:absolute after:inset-0 after:content-[''] group-hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-fuchsia-400"
            >
              {talent.name}
            </Link>
          </h3>
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-white/50 text-xs">
            <Badge size="sm">{BRANCH_LABELS[talent.branch]}</Badge>
            <span>{GENERATION_LABELS[talent.generation]}</span>
          </p>
        </div>
      </div>

      <p className="pl-2 text-white/45 text-xs">
        <time dateTime={talent.debutDate}>
          {labels.debuted.replace('{date}', formatDebut(talent.debutDate, locale))}
        </time>
      </p>

      {/* Above the stretched overlay so it stays independently clickable. */}
      <p className="relative z-10 pl-2">
        <Link
          href={musicHref}
          aria-label={labels.musicLinkAria.replace('{name}', talent.name)}
          data-testid={`talent-card-music-${talent.id}`}
          className="inline-flex items-center gap-1 rounded text-fuchsia-300 text-xs underline-offset-2 transition hover:text-fuchsia-200 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-fuchsia-400 motion-reduce:transition-none"
        >
          {labels.musicLink}
          <Icon name="arrow-right" className="h-3.5 w-3.5" />
        </Link>
      </p>
    </article>
  );
}

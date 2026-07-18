import Link from 'next/link';

import { MusicThumbnail } from '@/components/MusicThumbnail/MusicThumbnail';
import { VisuallyHidden } from '@/components/ui/VisuallyHidden';
import type { MusicKind } from '@/domain/music';
import { musicTalentPath, songHubHref } from '@/domain/music-url';
import type { Locale } from '@/i18n/config';
import type { Dictionary } from '@/i18n/types';
import { cn } from '@/utils/cn';
import { formatMinutes } from '@/utils/format';
import { fillTemplate } from '@/utils/template';

/**
 * One catalog card (issue #155) — a pure Server Component; the only client JS
 * underneath is the thumbnail's `onError` fallback.
 *
 * Truthfulness / a11y guardrails:
 *   - **NULL is "—", never 0 (hard gate).** A hidden like/comment count renders
 *     an em-dash with a screen-reader note, so absence can never read as zero.
 *   - **One accessible name per video.** The thumbnail + title share a single
 *     external link whose name is the title; the image stays `alt=""`.
 *   - **Type badge is color + text** (cover=sky, original=amber) — never color
 *     alone.
 *   - The song-hub link renders only with a non-empty `songKey` AND ≥2 videos
 *     sharing it (a lone cover has nothing to cross-navigate to). No graduation
 *     labels, no rankings.
 */
export type SongCardLabels = Dictionary['music']['card'];

/** Prebuilt, serializable card data — derived on the page, never raw rows. */
export interface SongCardData {
  /** YouTube video id. */
  id: string;
  title: string;
  kind: MusicKind;
  /** Locale-resolved host display name. */
  talentName: string;
  /**
   * Host talent id — when present the name links to the talent's music page
   * (`/music/talents/[talentId]`, #157). Optional so pre-#157 callers and the
   * talent page itself (a self-link is noise) can omit it.
   */
  talentId?: string;
  /** Host brand color (hex) for the leading dot + thumbnail fallback tint. */
  talentColor: string;
  /** ISO-8601 datetime the video went live. */
  startedAt: string;
  durationMin: number;
  viewCount: number | null;
  likeCount: number | null;
  commentCount: number | null;
  /** Canonical song key, or null when the video carries no song-name tag. */
  songKey: string | null;
  /** Catalog-wide count of videos sharing `songKey` (self included). */
  coverCount: number;
}

export interface SongCardProps {
  video: SongCardData;
  /** Active locale — drives hrefs and `Intl` formatting. */
  locale?: Locale;
  /** Locale-resolved strings. Defaults to English so the component stands alone. */
  labels?: SongCardLabels;
  /** Preload the thumbnail (first grid row only). */
  priority?: boolean;
  className?: string;
}

export const DEFAULT_LABELS: SongCardLabels = {
  cover: 'Cover',
  original: 'Original song',
  views: 'Views',
  likes: 'Likes',
  comments: 'Comments',
  statHidden: 'not published',
  otherCovers: 'See other covers ({count})',
};

/**
 * Kind-badge tints (cover=sky, original=amber) — shared with the song hub's
 * lineage cards (issue #156) so the two surfaces can never drift apart.
 */
export const KIND_BADGE: Record<MusicKind, string> = {
  cover: 'bg-sky-300/15 text-sky-300',
  original: 'bg-amber-300/15 text-amber-300',
};

function formatCount(value: number, locale: Locale): string {
  return new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 1 }).format(
    value,
  );
}

/** Locale-formatted upload date — shared with the lineage cards (issue #156). */
export function formatMusicDate(iso: string, locale: Locale): string {
  return new Intl.DateTimeFormat(locale, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(new Date(iso));
}

/**
 * One 👁/♥/💬 figure. `value: null` renders "—" + a sr-only note — never 0.
 * Exported for the song hub's lineage cards (issue #156) so the null-safe stat
 * rendering has exactly one implementation.
 */
export function MusicStat({
  icon,
  label,
  value,
  hiddenLabel,
  locale,
  testId,
}: {
  icon: string;
  label: string;
  value: number | null;
  hiddenLabel: string;
  locale: Locale;
  testId: string;
}) {
  return (
    <span className="inline-flex items-center gap-1 tabular-nums" data-testid={testId}>
      <span aria-hidden="true">{icon}</span>
      <VisuallyHidden as="span">{label}</VisuallyHidden>
      {value == null ? (
        <>
          <span aria-hidden="true">—</span>
          <VisuallyHidden as="span">{hiddenLabel}</VisuallyHidden>
        </>
      ) : (
        formatCount(value, locale)
      )}
    </span>
  );
}

export function SongCard({
  video,
  locale = 'en',
  labels = DEFAULT_LABELS,
  priority = false,
  className,
}: SongCardProps) {
  const showHubLink = video.songKey !== null && video.songKey !== '' && video.coverCount >= 2;

  return (
    <article
      className={cn(
        'group flex flex-col overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03] transition hover:border-white/20 motion-reduce:transition-none',
        className,
      )}
      data-testid={`song-card-${video.id}`}
    >
      {/* Single external link = thumbnail + title → one accessible name (the title). */}
      <a
        href={`https://www.youtube.com/watch?v=${video.id}`}
        target="_blank"
        rel="noopener noreferrer"
        className="flex flex-col"
        data-testid={`song-card-link-${video.id}`}
      >
        <MusicThumbnail videoId={video.id} accentColor={video.talentColor} priority={priority} />
        <h3 className="line-clamp-2 px-3 pt-2.5 text-sm font-semibold leading-snug text-white/90 group-hover:text-white">
          {video.title}
        </h3>
      </a>

      <div className="flex flex-1 flex-col gap-1.5 px-3 pb-3 pt-2">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
          <span
            className={cn(
              'inline-flex items-center rounded-full px-2 py-0.5 font-medium',
              KIND_BADGE[video.kind],
            )}
            data-testid={`song-card-kind-${video.id}`}
          >
            {video.kind === 'original' ? labels.original : labels.cover}
          </span>
          <span className="text-white/45">
            {formatMusicDate(video.startedAt, locale)}
            <span aria-hidden="true"> · </span>
            {formatMinutes(video.durationMin)}
          </span>
        </p>

        <p className="flex items-center gap-1.5 text-xs text-white/55">
          <span
            aria-hidden="true"
            className="inline-block h-2 w-2 shrink-0 rounded-full"
            style={{ backgroundColor: video.talentColor }}
          />
          {video.talentId ? (
            <Link
              href={musicTalentPath(locale, video.talentId)}
              className="truncate underline-offset-2 hover:text-white hover:underline"
              data-testid={`song-card-talent-${video.id}`}
            >
              {video.talentName}
            </Link>
          ) : (
            <span className="truncate">{video.talentName}</span>
          )}
        </p>

        <p className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-white/45">
          <MusicStat
            icon="👁"
            label={labels.views}
            value={video.viewCount}
            hiddenLabel={labels.statHidden}
            locale={locale}
            testId={`song-card-views-${video.id}`}
          />
          <MusicStat
            icon="♥"
            label={labels.likes}
            value={video.likeCount}
            hiddenLabel={labels.statHidden}
            locale={locale}
            testId={`song-card-likes-${video.id}`}
          />
          <MusicStat
            icon="💬"
            label={labels.comments}
            value={video.commentCount}
            hiddenLabel={labels.statHidden}
            locale={locale}
            testId={`song-card-comments-${video.id}`}
          />
        </p>

        {showHubLink && video.songKey && (
          <p className="mt-auto pt-1">
            <Link
              href={songHubHref(locale, video.songKey)}
              className="text-xs font-medium text-fuchsia-300 hover:text-fuchsia-200 hover:underline"
              data-testid={`song-card-hub-${video.id}`}
            >
              {fillTemplate(labels.otherCovers, { count: video.coverCount })}
            </Link>
          </p>
        )}
      </div>
    </article>
  );
}

import Link from 'next/link';

import {
  AnniversaryBadges,
  type AnniversaryLabels,
} from '@/components/AnniversaryBadges/AnniversaryBadges';
import { MusicThumbnail } from '@/components/MusicThumbnail/MusicThumbnail';
import { VisuallyHidden } from '@/components/ui/VisuallyHidden';
import type { AnniversaryBadge } from '@/domain/song/song-anniversary';
import { songHubHref } from '@/domain/song/song-url';
import { musicTalentPath } from '@/domain/talent/talent-url';
import type { MusicDisplayKind } from '@/domain/video/music';
import type { Locale } from '@/i18n/config';
import type { Dictionary } from '@/i18n/types';
import { cn } from '@/utils/cn';
import { formatMinutes } from '@/utils/format';
import { fillTemplate } from '@/utils/template';

/**
 * One **video** in the catalog (issue #155) — a pure Server Component; the only
 * client JS underneath is the thumbnail's `onError` fallback.
 *
 * Named `SongCard` until the OOUI restructure, which is exactly backwards: the
 * card carries a video id, a duration and a view count, and links out to one
 * upload. A *song* is the work several of these are covers of, and it has its
 * own card on the song collection (`docs/OOUI_MODEL.md` §5 — Song and Video are
 * different objects and must not share a name).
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
export type VideoCardLabels = Dictionary['music']['card'];

/** Prebuilt, serializable card data — derived on the page, never raw rows. */
export interface VideoCardData {
  /** YouTube video id. */
  id: string;
  title: string;
  kind: MusicDisplayKind;
  /** Locale-resolved host display name. */
  talentName: string;
  /**
   * Host talent id — when present the name links to the talent's music page
   * (`/talents/[talentId]/music`, #157). Optional so pre-#157 callers and the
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
  /** Celebration badges (issue #175); derived on the page. Absent → none shown. */
  badges?: readonly AnniversaryBadge[];
}

export interface VideoCardProps {
  video: VideoCardData;
  /** Active locale — drives hrefs and `Intl` formatting. */
  locale?: Locale;
  /** Locale-resolved strings. Defaults to English so the component stands alone. */
  labels?: VideoCardLabels;
  /** Anniversary/milestone badge strings (issue #175). */
  anniversaryLabels?: AnniversaryLabels;
  /** Preload the thumbnail (first grid row only). */
  priority?: boolean;
  className?: string;
}

export const DEFAULT_LABELS: VideoCardLabels = {
  cover: 'Cover',
  original: 'Original song',
  dance: 'Dance cover',
  views: 'Views',
  likes: 'Likes',
  comments: 'Comments',
  statHidden: 'not published',
  otherCovers: 'See other covers ({count})',
};

/**
 * Kind-badge tints (cover=sky, original=amber, dance=rose) — shared with the song
 * hub's lineage cards (issue #156) so the two surfaces can never drift apart. `dance`
 * (踊ってみた, #187) is tinted distinctly so it reads apart from a sung cover.
 */
export const KIND_BADGE: Record<MusicDisplayKind, string> = {
  cover: 'bg-sky-300/15 text-sky-300',
  original: 'bg-amber-300/15 text-amber-300',
  dance: 'bg-rose-300/15 text-rose-300',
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

export type MusicStatIcon = 'views' | 'likes' | 'comments';

/**
 * Inline SVG glyphs for the stat row. SVG instead of emoji (👁/♥/💬) so the
 * icons render consistently across platforms and inherit the muted text color
 * (`currentColor`) instead of full-color emoji rendering. `aria-hidden` — the
 * sr-only label next to each glyph carries the meaning.
 */
const STAT_ICON_PATHS: Record<MusicStatIcon, string> = {
  // Eye (views)
  views:
    'M2 12s3.5-6.5 10-6.5S22 12 22 12s-3.5 6.5-10 6.5S2 12 2 12Zm10 3a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z',
  // Heart (likes)
  likes:
    'M12 20.5 4.7 13a4.9 4.9 0 0 1 0-6.9 4.7 4.7 0 0 1 6.8 0l.5.6.5-.6a4.7 4.7 0 0 1 6.8 0 4.9 4.9 0 0 1 0 6.9L12 20.5Z',
  // Speech bubble (comments)
  comments:
    'M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v8a2.5 2.5 0 0 1-2.5 2.5H9l-4.2 3.6c-.5.4-.8.2-.8-.4V5.5Z',
};

function StatGlyph({ icon }: { icon: MusicStatIcon }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="h-3.5 w-3.5 shrink-0"
      fill="currentColor"
      data-testid={`stat-icon-${icon}`}
    >
      <path d={STAT_ICON_PATHS[icon]} fillRule="evenodd" clipRule="evenodd" />
    </svg>
  );
}

/**
 * One views/likes/comments figure. `value: null` renders "—" + a sr-only note —
 * never 0. Exported for the song hub's lineage cards (issue #156) so the
 * null-safe stat rendering has exactly one implementation.
 */
export function MusicStat({
  icon,
  label,
  value,
  hiddenLabel,
  locale,
  testId,
}: {
  icon: MusicStatIcon;
  label: string;
  value: number | null;
  hiddenLabel: string;
  locale: Locale;
  testId: string;
}) {
  return (
    <span className="inline-flex items-center gap-1 tabular-nums" data-testid={testId}>
      <StatGlyph icon={icon} />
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

export function VideoCard({
  video,
  locale = 'en',
  labels = DEFAULT_LABELS,
  anniversaryLabels,
  priority = false,
  className,
}: VideoCardProps) {
  const showHubLink = video.songKey !== null && video.songKey !== '' && video.coverCount >= 2;

  return (
    <article
      className={cn(
        'group flex flex-col overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03] transition hover:border-white/20 motion-reduce:transition-none',
        className,
      )}
      data-testid={`video-card-${video.id}`}
    >
      {/* Single external link = thumbnail + title → one accessible name (the title). */}
      <a
        href={`https://www.youtube.com/watch?v=${video.id}`}
        target="_blank"
        rel="noopener noreferrer"
        className="flex flex-col"
        data-testid={`video-card-link-${video.id}`}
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
            data-testid={`video-card-kind-${video.id}`}
          >
            {labels[video.kind]}
          </span>
          <span className="text-white/45">
            {formatMusicDate(video.startedAt, locale)}
            <span aria-hidden="true"> · </span>
            {formatMinutes(video.durationMin)}
          </span>
        </p>

        {video.badges && video.badges.length > 0 && (
          <AnniversaryBadges badges={video.badges} locale={locale} labels={anniversaryLabels} />
        )}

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
              data-testid={`video-card-talent-${video.id}`}
            >
              {video.talentName}
            </Link>
          ) : (
            <span className="truncate">{video.talentName}</span>
          )}
        </p>

        <p className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-white/45">
          <MusicStat
            icon="views"
            label={labels.views}
            value={video.viewCount}
            hiddenLabel={labels.statHidden}
            locale={locale}
            testId={`video-card-views-${video.id}`}
          />
          <MusicStat
            icon="likes"
            label={labels.likes}
            value={video.likeCount}
            hiddenLabel={labels.statHidden}
            locale={locale}
            testId={`video-card-likes-${video.id}`}
          />
          <MusicStat
            icon="comments"
            label={labels.comments}
            value={video.commentCount}
            hiddenLabel={labels.statHidden}
            locale={locale}
            testId={`video-card-comments-${video.id}`}
          />
        </p>

        {showHubLink && video.songKey && (
          <p className="mt-auto pt-1">
            <Link
              href={songHubHref(locale, video.songKey)}
              className="text-xs font-medium text-fuchsia-300 hover:text-fuchsia-200 hover:underline"
              data-testid={`video-card-hub-${video.id}`}
            >
              {fillTemplate(labels.otherCovers, { count: video.coverCount })}
            </Link>
          </p>
        )}
      </div>
    </article>
  );
}

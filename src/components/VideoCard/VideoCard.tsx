import Link from 'next/link';

import {
  AnniversaryBadges,
  type AnniversaryLabels,
} from '@/components/AnniversaryBadges/AnniversaryBadges';
import { VisuallyHidden } from '@/components/ui/VisuallyHidden';
import { VideoArt } from '@/components/VideoArt/VideoArt';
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
 * client JS underneath is the picture's fallback. A row on phones, a card from `md`.
 *
 * Named `SongCard` until the OOUI restructure, which is exactly backwards: the
 * card carries a video id, a duration and a view count, and links out to one
 * upload. A *song* is the work several of these are covers of, and it has its
 * own card on the song collection (`docs/OOUI_MODEL.md` §5 — Song and Video are
 * different objects and must not share a name).
 *
 * Truthfulness / a11y guardrails:
 *   - **NULL is "—", never 0 (hard gate).** A hidden view count renders
 *     an em-dash with a screen-reader note, so absence can never read as zero.
 *   - **One accessible name per video.** The thumbnail + title share a single
 *     external link whose name is the title; the image stays `alt=""`.
 *   - **The kind is plain text**, never a colour.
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
 * Kind-badge style, shared with the song hub's lineage cards (issue #156) so the
 * two surfaces can never drift apart. The label alone tells the kinds apart: the
 * accent colour is reserved for actions and selection.
 */
export const KIND_BADGE: Record<MusicDisplayKind, string> = {
  cover: 'bg-inset text-ink',
  original: 'bg-inset text-ink',
  dance: 'bg-inset text-ink',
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

const CARD_LINK =
  'inline-flex min-h-8 items-center underline decoration-white/40 underline-offset-4 hover:text-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus';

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
      className={cn('relative min-h-[84px] pl-[162px] md:min-h-0 md:pl-0', className)}
      data-testid={`video-card-${video.id}`}
    >
      {/* Single external link = picture + title → one accessible name (the title). */}
      <a
        href={`https://www.youtube.com/watch?v=${video.id}`}
        target="_blank"
        rel="noopener noreferrer"
        className="group block focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-4"
        data-testid={`video-card-link-${video.id}`}
      >
        <span className="absolute top-0 left-0 block w-[148px] md:static md:w-auto">
          <VideoArt
            videoId={video.id}
            shape="wide"
            accentColor={video.talentColor}
            eager={priority}
          />
        </span>
        <h3 className="line-clamp-2 font-medium text-[15px] leading-normal transition-colors group-hover:text-accent motion-reduce:transition-none md:mt-3">
          {video.title}
        </h3>
      </a>

      <div className="mt-1 flex flex-col text-[13px] text-muted">
        <p className="flex flex-wrap gap-x-2.5 tabular-nums">
          <span data-testid={`video-card-kind-${video.id}`}>{labels[video.kind]}</span>
          <span>{formatMusicDate(video.startedAt, locale)}</span>
          <span>{formatMinutes(video.durationMin)}</span>
          <MusicStat
            icon="views"
            label={labels.views}
            value={video.viewCount}
            hiddenLabel={labels.statHidden}
            locale={locale}
            testId={`video-card-views-${video.id}`}
          />
        </p>

        <p className="flex flex-wrap items-center gap-x-4">
          {video.talentId ? (
            <Link
              href={musicTalentPath(locale, video.talentId)}
              className={CARD_LINK}
              data-testid={`video-card-talent-${video.id}`}
            >
              {video.talentName}
            </Link>
          ) : (
            <span className="py-1">{video.talentName}</span>
          )}
          {showHubLink && video.songKey ? (
            <Link
              href={songHubHref(locale, video.songKey)}
              className={CARD_LINK}
              data-testid={`video-card-hub-${video.id}`}
            >
              {fillTemplate(labels.otherCovers, { count: video.coverCount })}
            </Link>
          ) : null}
        </p>

        {video.badges && video.badges.length > 0 && (
          <AnniversaryBadges badges={video.badges} locale={locale} labels={anniversaryLabels} />
        )}
      </div>
    </article>
  );
}

import Link from 'next/link';

import {
  AnniversaryBadges,
  type AnniversaryLabels,
} from '@/components/AnniversaryBadges/AnniversaryBadges';
import { MusicThumbnail } from '@/components/MusicThumbnail/MusicThumbnail';
import { Badge } from '@/components/ui/Badge';
import { Icon } from '@/components/ui/Icon';
import {
  DEFAULT_LABELS as CARD_DEFAULT_LABELS,
  formatMusicDate,
  KIND_BADGE,
  MusicStat,
  type VideoCardLabels,
} from '@/components/VideoCard/VideoCard';
import type { AnniversaryBadge } from '@/domain/song/song-anniversary';
import type { MusicDisplayKind } from '@/domain/video/music';
import type { Locale } from '@/i18n/config';
import type { Dictionary } from '@/i18n/types';
import { cn } from '@/utils/cn';
import { formatMinutes } from '@/utils/format';

/**
 * The song hub's cover lineage (epic #153, issue #156) — a pure Server
 * Component: an `<ol>` timeline with a decorative left rail, year dividers
 * (chronological view only), and equal-height, equally spaced cards.
 *
 * No-shaming hard gates, asserted by the colocated stories:
 *   - **No ordinals, ever.** Entries carry no rank numbers, no comparison bars,
 *     no "#1" — in *any* sort. The `<ol>` is semantic order only; its markers
 *     are suppressed.
 *   - **The card UI is identical across sorts.** A views-sorted lineage renders
 *     the very same cards, equally sized — popularity is a lens, not a podium.
 *   - **Time distance is never encoded as length.** Cards sit at a fixed gap;
 *     year labels — not stretched spacing — mark the passage of time.
 *   - **The pioneer badge sticks to the chronologically first cover** of the
 *     *whole* song (the page computes it pre-filter), so re-sorting or
 *     re-filtering can never crown a different "first".
 *   - Graduated talents appear like anyone else — no labels.
 *   - Empty/single states are encouraging, never a dead end.
 */
export type SongLineageLabels = Dictionary['music']['songHub']['lineage'];

/** One talent on a lineage card (host first, then the other participants). */
export interface LineageTalentRef {
  /** Locale-resolved display name. */
  name: string;
  /** Brand color (hex) for the dot. */
  color: string;
}

/** Prebuilt, serializable card data — derived on the page, never raw rows. */
export interface LineageCardData {
  /** YouTube video id. */
  id: string;
  title: string;
  kind: MusicDisplayKind;
  /** ISO-8601 datetime the video went live. */
  startedAt: string;
  durationMin: number;
  viewCount: number | null;
  likeCount: number | null;
  commentCount: number | null;
  /** Host first, then every other participant — all with brand-color dots. */
  talents: LineageTalentRef[];
  /** True on at most one entry: the chronologically first cover of the song. */
  isPioneer: boolean;
  /** Set when this entry opens a new calendar year (chrono sort only). */
  yearLabel: number | null;
  /** Celebration badges (issue #175); derived on the page. Absent → none shown. */
  badges?: readonly AnniversaryBadge[];
}

/** One empty-state shortcut chip, href prebuilt by the page via `songHubHref`. */
export interface SongLineageShortcut {
  label: string;
  href: string;
}

export interface SongLineageProps {
  /** Original-song versions, pinned above the lineage (chrono order, unfiltered). */
  pinned: LineageCardData[];
  /** The visible covers, already ordered by the active sort. */
  entries: LineageCardData[];
  /** Covers hidden by the current Shorts/karaoke view — drives the 0-visible notice. */
  hiddenCount?: number;
  /** Toggle shortcuts shown when every cover is hidden (never a dead end). */
  emptyShortcuts?: SongLineageShortcut[];
  /** Active locale — drives `Intl` formatting. */
  locale?: Locale;
  /** Locale-resolved strings. Defaults to English so the component stands alone. */
  labels?: SongLineageLabels;
  /** Kind/stat strings, shared with the catalog's `VideoCard`. */
  cardLabels?: VideoCardLabels;
  /** Anniversary/milestone badge strings (issue #175). */
  anniversaryLabels?: AnniversaryLabels;
  className?: string;
}

export const DEFAULT_LABELS: SongLineageLabels = {
  listAria: 'Cover lineage',
  originalHeading: 'Original song',
  pioneer: 'First to cover',
  onlyOne: 'Just this one for now — a new lineage may be starting right here.',
  hiddenNotice:
    'Covers of this song are Shorts or karaoke lives, hidden by default. Bring them in:',
  noCovers: 'No covers yet — the original stands alone for now, waiting to be passed on.',
  includeShorts: 'Include Shorts',
  includeKaraoke: 'Include karaoke lives',
};

/** Fallback tint when a card has no talents resolved (roster gap). */
const UNKNOWN_ACCENT = '#a1a1aa';

/**
 * One lineage card — horizontal (thumbnail left, facts right), visually
 * identical in every sort. The title is the card's only link, stretched over
 * the whole card via an `after` overlay — so the thumbnail is clickable too
 * while each video keeps exactly one accessible name (the title).
 */
function LineageCard({
  card,
  locale,
  cardLabels,
  anniversaryLabels,
  pioneerLabel,
  testId,
}: {
  card: LineageCardData;
  locale: Locale;
  cardLabels: VideoCardLabels;
  anniversaryLabels?: AnniversaryLabels;
  pioneerLabel: string;
  testId: string;
}) {
  const watchUrl = `https://www.youtube.com/watch?v=${card.id}`;
  const accent = card.talents[0]?.color ?? UNKNOWN_ACCENT;

  return (
    <article
      className="group relative flex gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-3 transition hover:border-white/20 motion-reduce:transition-none sm:gap-4"
      data-testid={testId}
    >
      <span className="w-28 shrink-0 self-start sm:w-44">
        <MusicThumbnail videoId={card.id} accentColor={accent} className="rounded-lg" />
      </span>

      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
          {card.isPioneer && (
            <Badge
              size="sm"
              className="bg-fuchsia-300/15 text-fuchsia-300"
              data-testid="lineage-pioneer"
            >
              <Icon name="flag" />
              {pioneerLabel}
            </Badge>
          )}
          <span
            className={cn(
              'inline-flex items-center rounded-full px-2 py-0.5 font-medium',
              KIND_BADGE[card.kind],
            )}
          >
            {cardLabels[card.kind]}
          </span>
          <span className="text-white/45">
            {formatMusicDate(card.startedAt, locale)}
            <span aria-hidden="true"> · </span>
            {formatMinutes(card.durationMin)}
          </span>
        </p>

        {card.badges && card.badges.length > 0 && (
          <AnniversaryBadges badges={card.badges} locale={locale} labels={anniversaryLabels} />
        )}

        <h3 className="line-clamp-2 text-sm font-semibold leading-snug sm:text-base">
          {/* Stretched link: the after-overlay makes the whole card the pointer
              target while this stays the card's single accessible link. */}
          <a
            href={watchUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-white/90 after:absolute after:inset-0 after:content-[''] group-hover:text-white"
            data-testid={`lineage-link-${card.id}`}
          >
            {card.title}
          </a>
        </h3>

        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-white/55">
          {card.talents.map((talent) => (
            <span key={talent.name} className="inline-flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="inline-block h-2 w-2 shrink-0 rounded-full"
                style={{ backgroundColor: talent.color }}
              />
              {talent.name}
            </span>
          ))}
        </p>

        <p className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-white/45">
          <MusicStat
            icon="views"
            label={cardLabels.views}
            value={card.viewCount}
            hiddenLabel={cardLabels.statHidden}
            locale={locale}
            testId={`lineage-views-${card.id}`}
          />
          <MusicStat
            icon="likes"
            label={cardLabels.likes}
            value={card.likeCount}
            hiddenLabel={cardLabels.statHidden}
            locale={locale}
            testId={`lineage-likes-${card.id}`}
          />
          <MusicStat
            icon="comments"
            label={cardLabels.comments}
            value={card.commentCount}
            hiddenLabel={cardLabels.statHidden}
            locale={locale}
            testId={`lineage-comments-${card.id}`}
          />
        </p>
      </div>
    </article>
  );
}

export function SongLineage({
  pinned,
  entries,
  hiddenCount = 0,
  emptyShortcuts = [],
  locale = 'en',
  labels = DEFAULT_LABELS,
  cardLabels = CARD_DEFAULT_LABELS,
  anniversaryLabels,
  className,
}: SongLineageProps) {
  return (
    <div className={cn('flex flex-col gap-6', className)} data-testid="song-lineage">
      {pinned.length > 0 && (
        <section aria-label={labels.originalHeading} className="flex flex-col gap-3">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-amber-300/90">
            {labels.originalHeading}
          </h2>
          {pinned.map((card) => (
            <LineageCard
              key={card.id}
              card={card}
              locale={locale}
              cardLabels={cardLabels}
              anniversaryLabels={anniversaryLabels}
              pioneerLabel={labels.pioneer}
              testId={`lineage-original-${card.id}`}
            />
          ))}
        </section>
      )}

      {entries.length === 0 ? (
        <div className="py-10 text-center" data-testid="song-lineage-empty">
          <p className="text-sm text-white/70">
            {hiddenCount > 0 ? labels.hiddenNotice : labels.noCovers}
          </p>
          {hiddenCount > 0 && emptyShortcuts.length > 0 && (
            <ul className="mt-4 flex flex-wrap justify-center gap-2">
              {emptyShortcuts.map((shortcut) => (
                <li key={shortcut.href}>
                  <Link
                    href={shortcut.href}
                    className="inline-flex items-center rounded-full border border-white/10 bg-white/5 px-3 py-1 text-sm text-white/70 transition hover:border-white/25 hover:text-white motion-reduce:transition-none"
                    data-testid="song-lineage-shortcut"
                  >
                    {shortcut.label}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : (
        <>
          {/* The rail + dots are pure decoration (aria-hidden); the list itself
              is a plain <ol> with suppressed markers — semantic order without
              visible ordinals (no-shaming hard gate). */}
          <ol aria-label={labels.listAria} className="relative flex list-none flex-col gap-4 pl-6">
            <span
              aria-hidden="true"
              className="absolute bottom-4 left-[7px] top-4 w-px bg-white/10"
            />
            {entries.map((card) => (
              <li key={card.id} className="relative">
                {card.yearLabel !== null && (
                  <p
                    className="mb-2 text-xs font-semibold uppercase tracking-wide text-white/40"
                    data-testid={`lineage-year-${card.yearLabel}`}
                  >
                    {card.yearLabel}
                  </p>
                )}
                <span
                  aria-hidden="true"
                  className="absolute -left-[21px] top-5 h-2.5 w-2.5 rounded-full border border-white/25 bg-white/15"
                />
                <LineageCard
                  card={card}
                  locale={locale}
                  cardLabels={cardLabels}
                  anniversaryLabels={anniversaryLabels}
                  pioneerLabel={labels.pioneer}
                  testId={`lineage-card-${card.id}`}
                />
              </li>
            ))}
          </ol>
          {entries.length === 1 && (
            <p className="text-center text-sm text-white/55" data-testid="lineage-only-one">
              {labels.onlyOne}
            </p>
          )}
        </>
      )}
    </div>
  );
}

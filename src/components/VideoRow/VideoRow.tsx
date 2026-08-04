import type { ReactNode } from 'react';

import { TalentChip } from '@/components/TalentChip/TalentChip';
import type { TalentRef, VideoRef } from '@/domain/view/refs';

export interface VideoRowProps {
  /** The video this row is about — see `src/domain/view/refs.ts`. */
  video: VideoRef;
  /** Who made it. Rendered above the title as a {@link TalentChip}. */
  talent: TalentRef;
  /**
   * Board-specific test-id prefix, e.g. `now-rising` yields
   * `now-rising-row-<videoId>` and `now-rising-link-<videoId>`. Each board keeps
   * the ids it had before this component existed.
   */
  testIdPrefix: string;
  /** Leading column — a rank badge, a progress ring, a thumbnail. */
  leading?: ReactNode;
  /** Trailing column — a sparkline, a chevron. */
  trailing?: ReactNode;
  /** Extra content on the talent line, after the name. */
  talentExtra?: ReactNode;
  /** The metric line under the title. */
  children?: ReactNode;
}

/**
 * One video in a list: who made it, what it is called, and how to watch it.
 *
 * `NowRising`, `Comeback`, and `CrystalBall` each carried a byte-identical copy
 * of this markup, differing only in their leading/trailing visual and their
 * metric line — so the same object (a video by a talent) was maintained in
 * three places. Those two axes are the slots; everything else is shared.
 *
 * The title links **out to YouTube**, which is deliberate: HoloSphere has no
 * per-video page, because the intent behind selecting a video is to watch it
 * (`docs/OOUI_MODEL.md` §3.3). The URL comes from the ref, never assembled here.
 */
export function VideoRow({
  video,
  talent,
  testIdPrefix,
  leading,
  trailing,
  talentExtra,
  children,
}: VideoRowProps) {
  return (
    <li
      className="flex items-center gap-3 py-3 sm:gap-4"
      data-testid={`${testIdPrefix}-row-${video.id}`}
    >
      {leading}

      <div className="min-w-0 flex-1">
        <TalentChip talent={talent}>{talentExtra}</TalentChip>
        <a
          href={video.watchUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="block truncate text-sm font-semibold text-white/90 hover:text-white hover:underline"
          data-testid={`${testIdPrefix}-link-${video.id}`}
        >
          {video.title}
        </a>
        {children && (
          <span className="mt-0.5 flex flex-wrap items-baseline gap-x-2 text-xs">{children}</span>
        )}
      </div>

      {trailing}
    </li>
  );
}

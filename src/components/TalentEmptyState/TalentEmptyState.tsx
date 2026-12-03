import Link from 'next/link';

import { VideoArt } from '@/components/VideoArt/VideoArt';
import { talentNameColor } from '@/domain/talent/talent-theme';
import type { ArtworkCrop } from '@/domain/video/artwork';

export interface TalentMate {
  id: string;
  name: string;
  /** Their colour (hex). */
  color: string;
  href: string;
  picture?: { videoId: string; crop: ArtworkCrop };
}

export interface TalentEmptyStateProps {
  /** 「動画はまだ集計していません」 */
  heading: string;
  /** Says how far the import has reached, and when their videos will show. */
  body: string;
  /** 「アソビ★まわり隊！のメンバー」 */
  matesHeading: string;
  /** The others in the same unit or generation. The section is left out when empty. */
  mates: readonly TalentMate[];
}

/**
 * The talent page for someone with no videos counted yet (D-empty-sp): no zeros,
 * just what is going on, and the people they debuted with.
 */
export function TalentEmptyState({ heading, body, matesHeading, mates }: TalentEmptyStateProps) {
  return (
    <div data-testid="talent-empty" className="flex flex-col gap-11">
      <section aria-labelledby="talent-empty-heading" className="border-white/18 border-t pt-6">
        <h2
          id="talent-empty-heading"
          className="font-light text-[28px] leading-[1.3] tracking-[-0.03em] lg:text-4xl"
        >
          {heading}
        </h2>
        <p className="mt-2.5 max-w-[40em] text-muted text-sm leading-[1.8]">{body}</p>
      </section>
      {mates.length > 0 ? (
        <section aria-labelledby="talent-mates-heading">
          <h2 id="talent-mates-heading" className="mb-4 font-light text-[22px] lg:text-2xl">
            {matesHeading}
          </h2>
          <ul className="grid grid-cols-3 gap-3 sm:grid-cols-4 sm:gap-5 lg:grid-cols-6">
            {mates.map((mate) => (
              <li key={mate.id} className="min-w-0">
                <Link
                  href={mate.href}
                  data-testid={`talent-mate-${mate.id}`}
                  className="group block focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-4"
                >
                  {mate.picture ? (
                    <VideoArt
                      videoId={mate.picture.videoId}
                      shape="portrait"
                      crop={mate.picture.crop}
                      size="lg"
                      fallback={<ColourPanel color={mate.color} />}
                    />
                  ) : (
                    <span className="relative block aspect-square sm:aspect-[3/4]">
                      <ColourPanel color={mate.color} />
                    </span>
                  )}
                  <span
                    className="mt-2 block break-keep font-light text-[15px] leading-[1.4] underline-offset-4 [overflow-wrap:anywhere] group-hover:underline"
                    style={{ color: talentNameColor(mate.color) ?? undefined }}
                  >
                    {mate.name}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

/** Stands in for a picture: their colour only. */
function ColourPanel({ color }: { color: string }) {
  return (
    <span aria-hidden="true" className="absolute inset-0" style={{ backgroundColor: color }} />
  );
}

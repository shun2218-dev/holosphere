import Link from 'next/link';

import { talentNameColor } from '@/domain/talent/talent-theme';
import type { TalentRef } from '@/domain/view/refs';

/**
 * A talent's name in their colour, in the row or tile of a video. It opens their page, above
 * the video's link, which covers the row. Without an `href` it is only the name.
 */
export function TalentName({ talent }: { talent: TalentRef }) {
  const style = { color: talentNameColor(talent.color) ?? undefined };
  if (!talent.href) return <span style={style}>{talent.name}</span>;
  return (
    <Link
      href={talent.href}
      style={style}
      className="relative z-10 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus"
    >
      {talent.name}
    </Link>
  );
}

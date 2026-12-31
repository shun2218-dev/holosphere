import type { ReactNode } from 'react';

import { cn } from '@/utils/cn';

/**
 * Other companies' logos, for links to their sites (#670). Not in `Icon`: their rules
 * don't allow another shape, line or colour, so these are the paths of the official
 * files, unchanged. Keep them 12 to 22px high, with free space around them.
 *
 *   - `youtube`: "small use" icons, https://developers.google.com/youtube/terms/branding-guidelines
 *   - `x`: https://about.x.com/en/who-we-are/brand-toolkit
 */
export type BrandLogoName = 'youtube' | 'youtube-black' | 'x';

const LOGOS: Record<BrandLogoName, { viewBox: string; width: string; paths: ReactNode }> = {
  youtube: {
    viewBox: '0 0 22.84 16',
    width: 'w-[22.84px]',
    paths: (
      <path
        fill="#fff"
        d="M20.34.48C18.57,0,11.41,0,11.41,0,11.41,0,4.27,0,2.5.48,1.52.75.75,1.52.47,2.5,0,4.27,0,7.99,0,7.99,0,7.99,0,11.71.47,13.5c.28.97,1.05,1.75,2.04,2.02,1.77.48,8.91.48,8.91.48,0,0,7.16,0,8.93-.48,1-.27,1.75-1.05,2.02-2.02.48-1.79.48-5.51.48-5.51,0,0,0-3.72-.48-5.49-.27-.98-1.02-1.75-2.02-2.02ZM9.14,11.43v-6.86l5.92,3.42-5.92,3.44Z"
      />
    ),
  },
  // On a light button. The triangle is white in the official file too.
  'youtube-black': {
    viewBox: '0 0 22.84 16',
    width: 'w-[22.84px]',
    paths: (
      <>
        <path
          fill="#212121"
          d="M2.5,15.52c-.98-.27-1.75-1.05-2.04-2.02-.47-1.79-.47-5.51-.47-5.51,0,0,0-3.72.47-5.49C.75,1.52,1.52.75,2.5.48c1.77-.48,8.91-.48,8.91-.48,0,0,7.16,0,8.93.48,1,.27,1.75,1.03,2.02,2.02.48,1.77.48,5.49.48,5.49,0,0,0,3.72-.48,5.51-.27.97-1.02,1.75-2.02,2.02-1.77.48-8.93.48-8.93.48,0,0-7.14,0-8.91-.48ZM9.14,11.43l5.92-3.44-5.92-3.42v6.86Z"
        />
        <polygon fill="#fff" points="9.14 11.43 15.07 7.99 9.14 4.57 9.14 11.43" />
      </>
    ),
  },
  x: {
    viewBox: '0 0 1200 1227',
    width: 'w-4',
    paths: (
      <path
        fill="#fff"
        d="M714.163 519.284L1160.89 0H1055.03L667.137 450.887L357.328 0H0L468.492 681.821L0 1226.37H105.866L515.491 750.218L842.672 1226.37H1200L714.137 519.284H714.163ZM569.165 687.828L521.697 619.934L144.011 79.6944H306.615L611.412 515.685L658.88 583.579L1055.08 1150.3H892.476L569.165 687.854V687.828Z"
      />
    ),
  },
};

export const BRAND_LOGO_NAMES = Object.keys(LOGOS) as BrandLogoName[];

/** 16px high. Decorative: the link's words say where it goes. */
export function BrandLogo({ name, className }: { name: BrandLogoName; className?: string }) {
  const { viewBox, width, paths } = LOGOS[name];
  return (
    <svg
      viewBox={viewBox}
      className={cn('inline-block h-4 shrink-0', width, className)}
      aria-hidden="true"
      data-testid={`brand-logo-${name}`}
    >
      {paths}
    </svg>
  );
}

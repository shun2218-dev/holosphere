import type { ElementType, HTMLAttributes, ReactNode } from 'react';

import { cn } from '@/utils/cn';

const GAP = {
  /** Homepage + analytics rhythm: 40 → 48px. */
  lg: 'gap-10 sm:gap-12',
  /** Talent dashboard rhythm: 32px. */
  md: 'gap-8',
} as const;

export type PageGap = keyof typeof GAP;

export interface PageContainerProps extends HTMLAttributes<HTMLElement> {
  /** Rendered element — `'main'` by default. */
  as?: ElementType;
  /** Vertical rhythm between top-level sections. */
  gap?: PageGap;
  /** The page's `Breadcrumb`: right under the nav, in place of the space there. */
  trail?: ReactNode;
  /** Allow `data-*` passthrough. */
  [dataAttribute: `data-${string}`]: string | number | boolean | undefined;
}

/**
 * The centered, max-width page shell shared by every route. Standardizes the
 * `mx-auto … max-w-[1280px] … px-5 md:px-10 py-8 sm:py-12` frame so the SP horizontal
 * padding is consistent everywhere — previously the talent page used a heavier
 * `px-6 py-12` with no mobile override, which is the fix this bakes in.
 */
export function PageContainer({
  as: Tag = 'main',
  gap = 'lg',
  trail,
  className,
  children,
  ...rest
}: PageContainerProps) {
  return (
    <Tag
      className={cn(
        'mx-auto flex w-full max-w-[1280px] flex-1 flex-col px-5 py-8 text-ink sm:py-12 md:px-10',
        GAP[gap],
        trail != null && 'pt-0 sm:pt-0',
        className,
      )}
      {...rest}
    >
      {trail}
      {children}
    </Tag>
  );
}

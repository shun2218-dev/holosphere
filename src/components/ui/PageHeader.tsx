import type { ReactNode } from 'react';

import { cn } from '@/utils/cn';

export interface PageHeaderProps {
  /** The page's `<h1>` — accepts rich nodes (e.g. the colored wordmark). */
  title: ReactNode;
  /** Optional lead paragraph under the title. */
  intro?: ReactNode;
  className?: string;
}

/**
 * A page's title and an optional line under it: the song list (`/music/songs`) and the
 * branch pages. The other pages have headers of their own.
 */
export function PageHeader({ title, intro, className }: PageHeaderProps) {
  return (
    <header className={cn('space-y-3', className)}>
      <h1 className="text-4xl font-light leading-tight tracking-[-0.03em] sm:text-5xl">{title}</h1>
      {intro != null ? <p className="max-w-2xl text-muted">{intro}</p> : null}
    </header>
  );
}

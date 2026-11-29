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
 * The standard page title block: a single `<h1>` plus an optional intro line.
 * Used by the homepage and analytics dashboard headers (the talent page keeps
 * its own avatar-led header).
 */
export function PageHeader({ title, intro, className }: PageHeaderProps) {
  return (
    <header className={cn('space-y-3', className)}>
      <h1 className="text-4xl font-light leading-tight tracking-[-0.03em] sm:text-5xl">{title}</h1>
      {intro != null ? <p className="max-w-2xl text-muted">{intro}</p> : null}
    </header>
  );
}

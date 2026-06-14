import { cn } from '@/utils/cn';

export interface NavBrandProps {
  className?: string;
}

/**
 * The HoloSphere wordmark — plain text (the page's own `<h1>` is the real
 * heading). Shared by the live `SiteNav` and the layout's `<Suspense>` fallback
 * so the two header frames never drift. `shrink-0` keeps it intact while other
 * row items collapse on narrow viewports.
 */
export function NavBrand({ className }: NavBrandProps) {
  return (
    <span className={cn('shrink-0 text-sm font-bold tracking-tight text-white', className)}>
      Holo<span className="text-fuchsia-400">Sphere</span>
    </span>
  );
}

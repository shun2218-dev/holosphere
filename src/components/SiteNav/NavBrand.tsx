import { Logo } from '@/components/ui/Logo';
import { cn } from '@/utils/cn';

export interface NavBrandProps {
  className?: string;
}

/**
 * The HoloSphere brand lockup in the header — the {@link Logo} mark + wordmark
 * (the page's own `<h1>` remains the real heading). Shared by the live `SiteNav`
 * and the layout's `<Suspense>` fallback so the two header frames never drift.
 * `shrink-0` keeps it intact while other row items collapse on narrow viewports.
 */
export function NavBrand({ className }: NavBrandProps) {
  return <Logo className={cn('shrink-0 text-sm', className)} />;
}

import { cn } from '@/utils/cn';

export interface LogoProps {
  className?: string;
  /** Allow `data-*` passthrough (e.g. `data-testid`). */
  [dataAttribute: `data-${string}`]: string | number | boolean | undefined;
}

/**
 * The HoloSphere wordmark. Plain type on purpose: the artwork carries the page,
 * and a talent's page recolours the accent without touching the brand.
 */
export function Logo({ className, ...rest }: LogoProps) {
  return (
    <span className={cn('font-medium text-ink', className)} {...rest}>
      HoloSphere
    </span>
  );
}

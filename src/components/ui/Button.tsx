import type { ComponentPropsWithoutRef } from 'react';

import { cn } from '@/utils/cn';

const BUTTON_VARIANT = {
  /** Pill-shaped text button. */
  ghost:
    'inline-flex items-center justify-center gap-2 rounded-full px-3 py-1 text-sm text-white/70 transition hover:bg-white/10 hover:text-white',
  /** Square icon button (e.g. the mobile menu trigger). */
  icon: 'grid h-10 w-10 place-items-center rounded-lg text-white/80 transition hover:bg-white/10 hover:text-white',
} as const;

export type ButtonVariant = keyof typeof BUTTON_VARIANT;

export interface ButtonProps extends ComponentPropsWithoutRef<'button'> {
  variant?: ButtonVariant;
}

/**
 * Base button primitive with a shared focus ring. Directive-free so it can be
 * rendered from either a Server or a Client Component (the mobile menu trigger
 * uses it inside the client `SiteNav`). Defaults `type="button"` to avoid
 * accidental form submits.
 */
export function Button({ variant = 'ghost', type = 'button', className, ...rest }: ButtonProps) {
  return (
    <button
      type={type}
      className={cn(
        BUTTON_VARIANT[variant],
        'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-fuchsia-400 disabled:pointer-events-none disabled:opacity-50',
        className,
      )}
      {...rest}
    />
  );
}

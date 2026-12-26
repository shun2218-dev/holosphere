import type { ComponentPropsWithRef } from 'react';

import { cn } from '@/utils/cn';

export type ButtonProps = ComponentPropsWithRef<'button'>;

/**
 * A square icon button (the phone menu's) with the shared focus ring. Give it an
 * `aria-label`. Directive-free so it can be
 * rendered from either a Server or a Client Component (the mobile menu trigger
 * uses it inside the client `SiteNav`). Defaults `type="button"` to avoid
 * accidental form submits.
 */
export function Button({ type = 'button', className, ...rest }: ButtonProps) {
  return (
    <button
      type={type}
      className={cn(
        'grid h-11 w-11 place-items-center rounded-lg text-muted transition hover:bg-inset hover:text-ink',
        'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:pointer-events-none disabled:opacity-50',
        className,
      )}
      {...rest}
    />
  );
}

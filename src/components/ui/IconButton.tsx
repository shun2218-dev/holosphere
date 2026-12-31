import type { ComponentPropsWithRef } from 'react';

import { cn } from '@/utils/cn';

export type IconButtonProps = ComponentPropsWithRef<'button'>;

/**
 * A square icon button (the header menu's, and its ×) with the shared focus ring and no
 * background in any state (#636). Give it an `aria-label`. Directive-free so it can be
 * rendered from either a Server or a Client Component (the menu's button
 * uses it inside the client `SiteNav`). Defaults `type="button"` to avoid
 * accidental form submits.
 */
export function IconButton({ type = 'button', className, ...rest }: IconButtonProps) {
  return (
    <button
      type={type}
      className={cn(
        'grid h-11 w-11 place-items-center text-ink transition-colors hover:text-accent motion-reduce:transition-none',
        'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:pointer-events-none disabled:opacity-50',
        className,
      )}
      {...rest}
    />
  );
}

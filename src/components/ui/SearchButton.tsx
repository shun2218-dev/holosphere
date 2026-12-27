import { cn } from '@/utils/cn';

import { Icon } from './Icon';

export interface SearchButtonProps {
  label: string;
  /** Its size: at least 44px. */
  className?: string;
}

/** Sends a search: a filled square, the page's main action (#525). */
export function SearchButton({ label, className = 'size-12' }: SearchButtonProps) {
  return (
    <button
      type="submit"
      aria-label={label}
      className={cn(
        'grid shrink-0 place-items-center bg-accent text-on-accent transition hover:brightness-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-4 motion-reduce:transition-none',
        className,
      )}
    >
      <Icon name="search" size="lg" />
    </button>
  );
}

import { Icon } from './Icon';

export interface SearchButtonProps {
  label: string;
}

/** Sends a search: a filled 44px square, the page's main action (#525). */
export function SearchButton({ label }: SearchButtonProps) {
  return (
    <button
      type="submit"
      aria-label={label}
      className="grid size-11 shrink-0 place-items-center bg-accent text-on-accent transition hover:brightness-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-4 motion-reduce:transition-none"
    >
      <Icon name="search" size="lg" />
    </button>
  );
}

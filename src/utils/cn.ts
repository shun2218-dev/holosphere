export type ClassValue = string | false | null | undefined;

/**
 * Join Tailwind class names, dropping falsy entries so conditional classes read
 * cleanly: `cn('base', active && 'is-active')`.
 *
 * Deliberately dependency-free — it does NOT dedupe or resolve conflicting
 * utilities (no `tailwind-merge`). Compose base classes first and let later,
 * caller-supplied classes win by source order.
 */
export function cn(...classes: ClassValue[]): string {
  return classes.filter(Boolean).join(' ');
}

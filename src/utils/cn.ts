export type ClassValue = string | false | null | undefined;

/**
 * Join Tailwind class names, dropping falsy entries so conditional classes read
 * cleanly: `cn('base', active && 'is-active')`.
 *
 * Deliberately dependency-free — it does NOT dedupe or resolve conflicting
 * utilities (no `tailwind-merge`).
 *
 * **Conflicting utilities do not resolve by argument order.** Both land in the
 * class attribute, and which one applies is decided by the order Tailwind emits
 * them into the stylesheet — so `cn('h-[1em]', 'h-6')` renders at 1em, because
 * arbitrary-value utilities are emitted last. This bit us for the whole life of
 * the `Icon` component (issue #233), where every caller's size override was
 * silently dead.
 *
 * So: never pass a utility that a base class already sets. When a component needs
 * a caller-varied dimension, give it a **prop** that selects exactly one class
 * (see `Icon`'s `size`, `Card`'s `padding`, `Badge`'s `size`) instead of relying
 * on `className` to override.
 */
export function cn(...classes: ClassValue[]): string {
  return classes.filter(Boolean).join(' ');
}

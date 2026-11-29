'use client';

import { usePathname } from 'next/navigation';
import { type RefObject, useCallback, useEffect, useId, useRef, useState } from 'react';

export interface HeaderMenu {
  /** Whether the mobile disclosure panel is open. */
  open: boolean;
  /** Toggle the panel — the hamburger button's handler. */
  toggle: () => void;
  /** Force the panel closed. */
  close: () => void;
  /** Stable id linking the trigger's `aria-controls` to the panel's `id`. */
  menuId: string;
  /** Attach to the trigger so Escape can return focus to it. */
  triggerRef: RefObject<HTMLButtonElement | null>;
}

/**
 * State + behavior for the mobile navigation disclosure:
 *  - `toggle` / `close` drive the panel;
 *  - it auto-closes when the route changes (keyed on `usePathname`) so a tapped
 *    link or a language switch doesn't leave the menu hanging open;
 *  - Escape closes it while open and returns focus to the trigger, so focus is
 *    never left on a link that just disappeared;
 *  - `menuId` (SSR-safe via `useId`) wires the trigger to the panel for a11y.
 *
 * Kept as a hook so `SiteNav` stays a thin presentational client component.
 */
export function useHeaderMenu(): HeaderMenu {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const menuId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);

  const close = useCallback(() => setOpen(false), []);
  const toggle = useCallback(() => setOpen((value) => !value), []);

  // Collapse the menu once a navigation resolves to a new path. `pathname` is the
  // trigger, not a value the body reads — re-running on its change IS the intent.
  // biome-ignore lint/correctness/useExhaustiveDependencies: pathname is an intentional change-trigger dependency, not used inside the effect.
  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  // Escape-to-close, bound only while the panel is open.
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      triggerRef.current?.focus();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open]);

  return { open, toggle, close, menuId, triggerRef };
}

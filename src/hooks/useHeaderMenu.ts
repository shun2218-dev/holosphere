'use client';

import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useId, useState } from 'react';

export interface HeaderMenu {
  /** Whether the mobile disclosure panel is open. */
  open: boolean;
  /** Toggle the panel — the hamburger button's handler. */
  toggle: () => void;
  /** Force the panel closed. */
  close: () => void;
  /** Stable id linking the trigger's `aria-controls` to the panel's `id`. */
  menuId: string;
}

/**
 * State + behavior for the mobile navigation disclosure:
 *  - `toggle` / `close` drive the panel;
 *  - it auto-closes when the route changes (keyed on `usePathname`) so a tapped
 *    link or a language switch doesn't leave the menu hanging open;
 *  - Escape closes it while open (WCAG 1.4.13 dismissible);
 *  - `menuId` (SSR-safe via `useId`) wires the trigger to the panel for a11y.
 *
 * Kept as a hook so `SiteNav` stays a thin presentational client component.
 */
export function useHeaderMenu(): HeaderMenu {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const menuId = useId();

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
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open]);

  return { open, toggle, close, menuId };
}

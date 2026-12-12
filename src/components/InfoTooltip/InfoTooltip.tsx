'use client';

import { type ReactNode, useId, useLayoutEffect, useRef, useState } from 'react';

/** The gap the card keeps from each side of the viewport, in px (Tailwind's 1rem). */
const VIEWPORT_GUTTER = 16;

export interface InfoTooltipProps {
  /** Accessible name for the trigger — describes what the info is about. */
  label: string;
  /** The explanatory content shown in the popover. */
  children: ReactNode;
  className?: string;
}

/**
 * An "ⓘ" info trigger that reveals an explanatory card on hover, focus, or
 * click. Implemented with React state rather than `popover="hint"` / interest
 * invokers so it works in every browser without a polyfill, matching the
 * hover-card pattern already used elsewhere in the app.
 *
 * Accessibility: the trigger is a real `<button>` with `aria-describedby`; the
 * card opens on focus for keyboard users and closes on Escape (WCAG 1.4.13
 * dismissible). The card is a DOM descendant of the wrapper with no dead gap, so
 * the pointer can travel onto it without it closing (hoverable).
 *
 * The card opens below the trigger, starting at its left edge. Near the right edge
 * of a phone (320–390px wide) that would run off the screen, so the card is at most
 * the viewport less a 16px gutter on each side, and is moved left just enough to
 * stay inside it (#361).
 */
export function InfoTooltip({ label, children, className }: InfoTooltipProps) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const anchorRef = useRef<HTMLSpanElement>(null);
  const cardRef = useRef<HTMLSpanElement>(null);
  // How far the card moves from the trigger's left edge to stay on screen.
  const [shift, setShift] = useState(0);

  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const anchor = anchorRef.current;
      const card = cardRef.current;
      if (!anchor || !card) return;
      const left = anchor.getBoundingClientRect().left;
      const viewport = document.documentElement.clientWidth;
      const maxLeft = viewport - VIEWPORT_GUTTER - card.offsetWidth;
      const target = Math.max(VIEWPORT_GUTTER, Math.min(left, maxLeft));
      setShift(target - left);
    };
    place();
    // The trigger moves when the screen is resized, or when the web font arrives
    // and the heading beside it changes width.
    let active = true;
    document.fonts?.ready.then(() => {
      if (active) place();
    });
    window.addEventListener('resize', place);
    return () => {
      active = false;
      window.removeEventListener('resize', place);
    };
  }, [open]);

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: hover affordance on a presentational wrapper; the real control is the inner <button> (focus/blur covers keyboard).
    <span
      ref={anchorRef}
      className={`relative inline-flex ${className ?? ''}`}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-describedby={open ? id : undefined}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onClick={() => setOpen((v) => !v)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') setOpen(false);
        }}
        className="grid h-5 w-5 shrink-0 cursor-help place-items-center rounded-full border border-white/30 text-[11px] font-semibold leading-none text-muted transition hover:border-white/70 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
      >
        i
      </button>
      {open && (
        // `top-full` + `pt-2` keeps a transparent bridge under the trigger so the
        // pointer can reach the card without crossing a gap that would close it.
        <span className="absolute left-0 top-full z-30 pt-2" style={{ left: shift }}>
          <span
            ref={cardRef}
            id={id}
            role="tooltip"
            className="block w-72 max-w-[calc(100vw-2rem)] rounded-xl border border-white/10 bg-[#15151f] p-4 text-xs leading-relaxed text-muted shadow-xl"
          >
            {children}
          </span>
        </span>
      )}
    </span>
  );
}

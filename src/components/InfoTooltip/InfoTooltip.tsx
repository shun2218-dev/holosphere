'use client';

import { type ReactNode, useId, useState } from 'react';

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
 */
export function InfoTooltip({ label, children, className }: InfoTooltipProps) {
  const [open, setOpen] = useState(false);
  const id = useId();

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: hover affordance on a presentational wrapper; the real control is the inner <button> (focus/blur covers keyboard).
    <span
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
        className="grid h-5 w-5 shrink-0 cursor-help place-items-center rounded-full border border-white/30 text-[11px] font-semibold leading-none text-white/60 transition hover:border-white/70 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-fuchsia-400"
      >
        i
      </button>
      {open && (
        // `top-full` + `pt-2` keeps a transparent bridge under the trigger so the
        // pointer can reach the card without crossing a gap that would close it.
        <span className="absolute left-0 top-full z-30 pt-2">
          <span
            id={id}
            role="tooltip"
            className="block w-72 rounded-xl border border-white/10 bg-[#15151f] p-4 text-xs leading-relaxed text-white/70 shadow-xl"
          >
            {children}
          </span>
        </span>
      )}
    </span>
  );
}

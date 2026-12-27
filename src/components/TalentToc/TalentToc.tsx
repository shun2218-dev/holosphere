'use client';

import type { MouseEvent } from 'react';

import type { TocItem } from '@/domain/talent/talent-frame';

export interface TalentTocProps {
  /** From `talentTocItems`: only the sections with content, in page order. */
  items: readonly TocItem[];
  /** 「このページの目次」 */
  label: string;
}

/**
 * Next keeps a page you leave in the document, hidden. After going from one talent to
 * another, the hidden page's section can come first with the same id, and a plain
 * `#id` link would jump to it, which doesn't move the window. Only then does a click
 * scroll to this page's own section instead, and put the hash in the address.
 */
export function onTocClick(event: MouseEvent<HTMLAnchorElement>, id: string) {
  if (event.defaultPrevented || event.button !== 0) return;
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const root = event.currentTarget.closest('nav')?.parentElement;
  const own = root?.querySelector<HTMLElement>(`[id="${CSS.escape(id)}"]`);
  if (!own || document.getElementById(id) === own) return;
  event.preventDefault();
  // The keyboard goes on from the section, as after the link's own jump.
  if (!own.hasAttribute('tabindex')) own.setAttribute('tabindex', '-1');
  own.focus({ preventScroll: true });
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  // `scrollIntoView` keeps to the page's `scroll-padding-top`, like the link would.
  own.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
  window.history.pushState(window.history.state, '', `#${id}`);
}

/**
 * The talent page's table of contents. It sticks to the top of the window while the
 * page scrolls, and wraps onto more lines on a phone. Plain links to the sections'
 * ids, so it works without JavaScript. Nothing when there are no sections.
 */
export function TalentToc({ items, label }: TalentTocProps) {
  if (items.length === 0) return null;
  return (
    <nav
      aria-label={label}
      data-testid="talent-toc"
      // `globals.css` keeps scroll targets clear of it while this is on the page.
      data-talent-toc=""
      // The band behind it (`::before`): the page's own colour, so the sections pass
      // under it cleanly, and a touch see-through, so over the backdrop's artwork it
      // reads as a veil, not a solid strip. On a screen wider than the page, the
      // shadow carries the same colour out to both edges of the window (a shadow,
      // unlike a wider box, adds no sideways scrolling), and the clip keeps it from
      // spreading up and down. Only the band is clipped, never the links, so a focus
      // ring on the first line shows whole. The list's 2px top padding is room for
      // that ring's top edge when the bar is stuck at the very top of the window.
      className="sticky top-0 z-30 -mx-5 px-5 before:absolute before:inset-0 before:-z-10 before:bg-page/90 before:shadow-[0_0_0_100vmax_color-mix(in_oklab,var(--hs-page)_90%,transparent)] before:content-[''] before:[clip-path:inset(0_-100vmax)] md:-mx-10 md:px-10"
    >
      <ul className="flex flex-wrap gap-x-[18px] border-white/18 border-b pt-0.5 text-sm md:gap-x-7">
        {items.map((item) => (
          <li key={item.id}>
            <a
              href={`#${item.id}`}
              onClick={(event) => onTocClick(event, item.id)}
              data-testid={`talent-toc-${item.id}`}
              // The box to tap and the focus ring are `::before`, centred on the text and at
              // least 44px wide. The link itself is only as wide as its text, so a short
              // first label (「歌」) still starts at the page's left edge.
              className="relative flex min-h-11 items-center text-muted underline-offset-4 outline-none before:absolute before:inset-y-0 before:left-1/2 before:w-[max(100%+6px,44px)] before:-translate-x-1/2 before:content-[''] hover:text-ink hover:underline focus-visible:before:outline focus-visible:before:outline-2 focus-visible:before:outline-focus"
            >
              {item.label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

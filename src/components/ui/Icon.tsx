import type { ReactNode, SVGProps } from 'react';

import { cn } from '@/utils/cn';

/**
 * The project's shared inline-SVG icon set (issue #191).
 *
 * Why this exists: decorative celebration/empty-state glyphs used to be full-color
 * emoji (🌟🎤✨🆕🏆🎂📈🔥💎💓💜💬🕊️♪🎮🏅), which render in platform-specific emoji
 * fonts and clash with the site's muted, monochrome line-art design. These icons
 * are **line art on `currentColor`** — they inherit the surrounding text color and
 * per-badge tint. Every icon the site draws is here (#526): `no-inline-svg.test.ts`
 * keeps new ones from being drawn inside a component.
 *
 * a11y: every icon is `aria-hidden` by default — the meaning is always carried by
 * an adjacent visible label or an sr-only note, never by the glyph alone. Pass a
 * `title` only when an icon is the *sole* carrier of meaning (rare).
 *
 * Sizing: the `<svg>` defaults to `h-[1em] w-[1em]` so an inline icon matches the
 * surrounding font size (a `text-xs` badge gets a ~12px icon). Override with a
 * `className` (e.g. `h-8 w-8`) for standalone empty-state glyphs.
 */
export type IconName =
  | 'search' // submit a search
  | 'list' // the list view
  | 'calendar' // the calendar view
  | 'globe' // the other language
  | 'share' // share a record
  | 'eye' // a view count
  | 'sort' // the order of a list
  | 'close' // empty a field, take a choice out
  | 'warning' // something failed
  | 'trophy' // view milestone / most-viewed
  | 'cake' // anniversary
  | 'music-note' // thumbnail placeholder
  | 'arrow-right' // after a link's words: where it goes
  | 'caret-left' // the previous page of a list
  | 'caret-right' // beside a count that is a link; the next page of a list
  | 'arrow-left' // "back to the parent" breadcrumb
  | 'arrow-down' // before a link to a section further down the page
  | 'arrow-up-right' // a link that leaves the site (a YouTube channel)
  | 'check' // selected facet / filter chip
  | 'caret-up' // trend rising
  | 'caret-down'; // opens and closes what is under it, or a list to choose from

/**
 * Inner SVG geometry per icon, drawn on a 24×24 grid as line art (stroked with
 * `currentColor`, round joins). Kept intentionally simple so glyphs stay legible
 * down to ~12px inside a badge.
 */
const ICON_PATHS: Record<IconName, ReactNode> = {
  trophy: (
    <>
      <path d="M7 4h10v4.5a5 5 0 0 1-10 0z" />
      <path d="M7 5.5H5a2 2 0 0 0 2 3.8" />
      <path d="M17 5.5h2a2 2 0 0 1-2 3.8" />
      <path d="M12 13.5V17" />
      <path d="M8.5 20.5h7l-.6-3.5h-5.8z" />
    </>
  ),
  cake: (
    <>
      <path d="M4 20.5h16" />
      <path d="M5 20.5v-6.5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v6.5" />
      <path d="M4.5 15.5c1.15 0 1.15 1 2.3 1s1.15-1 2.3-1 1.15 1 2.3 1 1.15-1 2.3-1 1.15 1 2.3 1 1.15-1 2.3-1" />
      <path d="M12 8.5V12" />
      <path d="M12 4.3c.9.8 1.3 1.3 1.3 2a1.3 1.3 0 0 1-2.6 0c0-.7.4-1.2 1.3-2z" />
    </>
  ),
  'music-note': (
    <>
      <path d="M9 18V6l10-2v10" />
      <circle cx="6" cy="18" r="3" />
      <circle cx="16" cy="16" r="3" />
    </>
  ),
  // Drawn on the same 24×24 grid as the rest, but on the text baseline's optical
  // centre (y=12) with a shorter shaft than a typographic arrow — at 1em next to
  // a label it reads as an affordance, not as punctuation.
  search: (
    <>
      <circle cx="10.5" cy="10.5" r="6.5" />
      <path d="M15.5 15.5L20 20" />
    </>
  ),
  list: <path d="M9 6h11M9 12h11M9 18h11M4 6h1M4 12h1M4 18h1" />,
  calendar: <path d="M4 6h16v14H4zM4 10h16M8 3v4M16 3v4" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  globe: (
    <>
      <circle cx="12" cy="12" r="9" />
      <ellipse cx="12" cy="12" rx="4" ry="9" />
      <path d="M3.6 9h16.8M3.6 15h16.8" />
    </>
  ),
  share: <path d="M4 12v7a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7M12 15V3M8 7l4-4 4 4" />,
  // The one filled icon: the owner kept its shape for now (#526, 2026-12-27).
  eye: (
    <path
      d="M2 12s3.5-6.5 10-6.5S22 12 22 12s-3.5 6.5-10 6.5S2 12 2 12Zm10 3a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z"
      fill="currentColor"
      fillRule="evenodd"
      stroke="none"
    />
  ),
  sort: <path d="M8 19V5M4 9l4-4 4 4M16 5v14M12 15l4 4 4-4" />,
  // The dot is a line of no length, drawn by its round ends.
  warning: <path d="M12 4L21.5 20h-19zM12 10v4.5M12 17.25v.01" />,
  'arrow-right': (
    <>
      <path d="M5 12h13" />
      <path d="M13 7l5 5-5 5" />
    </>
  ),
  'arrow-left': (
    <>
      <path d="M19 12H6" />
      <path d="M11 7l-5 5 5 5" />
    </>
  ),
  'arrow-down': (
    <>
      <path d="M12 5v13" />
      <path d="M7 13l5 5 5-5" />
    </>
  ),
  'arrow-up-right': (
    <>
      <path d="M7 17L17 7" />
      <path d="M9 7h8v8" />
    </>
  ),
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  // The trend trio. `caret-up` and `caret-down` are exact mirrors (y → 24−y) and
  // both are stroked, unlike the ▲/▽ pair they replace — a filled up-triangle
  // against a hollow down-triangle gave "rising" more visual weight than
  // "falling", which is editorialising a neutral fact.
  // Ink spans y 8–16 (a third of the box), matching `check` and the arrow heads.
  // A shallower caret shrinks to a ~3px hairline beside 12px text and reads as
  // weaker than the ▲ it replaces.
  'caret-up': <path d="M4 16l8-8 8 8" />,
  'caret-down': <path d="M4 8l8 8 8-8" />,
  // Exact mirrors (x → 24−x): the pager shows them as a pair (#630).
  'caret-left': <path d="M16 4l-8 8 8 8" />,
  'caret-right': <path d="M8 4l8 8-8 8" />,
};

/**
 * The icon's rendered box. Exactly **one** of these classes is ever emitted, which
 * is the whole point of the prop (issue #233): sizing used to be an ad-hoc
 * `className="h-6 w-6"`, but `cn` is a plain join with no `tailwind-merge`, so the
 * default `h-[1em]` and the caller's `h-6` both landed in the class attribute and
 * Tailwind's stylesheet order — not the attribute order — silently handed the win
 * to the arbitrary-value default. Every such override across the app was dead.
 *
 * `text` (the default) keeps an inline icon locked to the surrounding font size,
 * which is what an affordance beside a label wants. The fixed steps are for
 * standalone glyphs: empty-state marks, badge tiles, thumbnail placeholders.
 */
const ICON_SIZE = {
  /** 1em — tracks the surrounding text. */
  text: 'h-[1em] w-[1em]',
  /** 14px */
  xs: 'h-3.5 w-3.5',
  /** 16px */
  sm: 'h-4 w-4',
  /** 20px */
  md: 'h-5 w-5',
  /** 24px */
  lg: 'h-6 w-6',
  /** 32px */
  xl: 'h-8 w-8',
} as const;

export type IconSize = keyof typeof ICON_SIZE;

export interface IconProps extends Omit<SVGProps<SVGSVGElement>, 'name'> {
  name: IconName;
  /**
   * Rendered box; defaults to `text` (1em). **Size the icon with this prop, never
   * with `h-*`/`w-*` in `className`** — a size utility passed that way is silently
   * ignored (see {@link ICON_SIZE}), and a test guards against it.
   */
  size?: IconSize;
  /**
   * Accessible name. Omit (the default) for a decorative icon paired with visible
   * or sr-only text — it renders `aria-hidden`. Provide only when the icon alone
   * must convey meaning.
   */
  title?: string;
  className?: string;
}

/**
 * Render one line-art icon from {@link IconName}. Decorative by default
 * (`aria-hidden`); pass `title` to give it an accessible name, `size` to give it
 * a fixed box.
 */
export function Icon({ name, size = 'text', title, className, ...rest }: IconProps) {
  const decorative = title === undefined;
  return (
    <svg
      viewBox="0 0 24 24"
      className={cn('inline-block shrink-0', ICON_SIZE[size], className)}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      role={decorative ? undefined : 'img'}
      aria-hidden={decorative ? true : undefined}
      aria-label={title}
      data-testid={`icon-${name}`}
      {...rest}
    >
      {title !== undefined && <title>{title}</title>}
      {ICON_PATHS[name]}
    </svg>
  );
}

/** Every icon name, in registry order — handy for the story grid. */
export const ICON_NAMES = Object.keys(ICON_PATHS) as IconName[];

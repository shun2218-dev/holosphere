import type { ReactNode, SVGProps } from 'react';

import { cn } from '@/utils/cn';

/**
 * The project's shared inline-SVG icon set (issue #191).
 *
 * Why this exists: decorative celebration/empty-state glyphs used to be full-color
 * emoji (🌟🎤✨🆕🏆🎂📈🔥💎💓💜💬🕊️♪🎮🏅), which render in platform-specific emoji
 * fonts and clash with the site's muted, monochrome line-art design. These icons
 * are **line art on `currentColor`** — they inherit the surrounding text color and
 * per-badge tint, exactly like the existing `StatGlyph`/`ShareIcon` convention
 * documented in `VideoCard.tsx`.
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
  | 'star' // debut / "First song", replay active chapter
  | 'microphone' // first cover
  | 'sparkles' // first original, replay chapter marker
  | 'sparkle-new' // latest original ("new")
  | 'trophy' // view milestone / most-viewed
  | 'cake' // anniversary
  | 'medal' // generic achievement
  | 'gamepad' // nth game stream
  | 'heart' // devotion warmth
  | 'chat' // devotion conversation
  | 'trending-up' // growth empty states
  | 'fire' // now-rising top ranks
  | 'gem' // comeback top ranks
  | 'heart-pulse' // fandom pulse
  | 'flag' // song-lineage pioneer (first to cover)
  | 'music-note' // thumbnail placeholder
  | 'arrow-right' // "go to this section" affordance on link cards
  | 'arrow-left' // "back to the parent" breadcrumb
  | 'arrow-up-right' // a link that leaves the site (a YouTube channel)
  | 'check' // selected facet / filter chip
  | 'caret-up' // trend rising
  | 'caret-down' // trend falling
  | 'dash'; // trend flat / unchanged

/**
 * Inner SVG geometry per icon, drawn on a 24×24 grid as line art (stroked with
 * `currentColor`, round joins). Kept intentionally simple so glyphs stay legible
 * down to ~12px inside a badge.
 */
const ICON_PATHS: Record<IconName, ReactNode> = {
  star: (
    <path d="M12 3.5l2.6 5.27 5.82.85-4.21 4.1.99 5.79L12 16.77l-5.2 2.74.99-5.79L3.58 9.62l5.82-.85z" />
  ),
  microphone: (
    <>
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M6 11a6 6 0 0 0 12 0" />
      <path d="M12 17v4" />
      <path d="M8.5 21h7" />
    </>
  ),
  sparkles: (
    <>
      <path d="M9 3.5l1.25 3.5 3.5 1.25-3.5 1.25L9 13l-1.25-3.5L4.25 8.25l3.5-1.25z" />
      <path d="M17 13l.9 2.35 2.35.9-2.35.9L17 20.5l-.9-2.35L13.75 17.25l2.35-.9z" />
    </>
  ),
  'sparkle-new': (
    <>
      <path d="M10 3.5l1.4 3.9 3.9 1.4-3.9 1.4L10 14.1l-1.4-3.9L4.7 8.8l3.9-1.4z" />
      <path d="M18 4v4" />
      <path d="M16 6h4" />
    </>
  ),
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
  medal: (
    <>
      <path d="M8 3l2.4 4.6" />
      <path d="M16 3l-2.4 4.6" />
      <circle cx="12" cy="14.5" r="5.5" />
      <circle cx="12" cy="14.5" r="2.2" />
    </>
  ),
  gamepad: (
    <>
      <path d="M7 8.5h10a4.5 4.5 0 0 1 4.5 4.5 2.4 2.4 0 0 1-4.5 1.15l-.5-1.15H7.5l-.5 1.15A2.4 2.4 0 0 1 2.5 13 4.5 4.5 0 0 1 7 8.5z" />
      <path d="M7 11.5h2.4" />
      <path d="M8.2 10.3v2.4" />
      <path d="M15 11h.01" />
      <path d="M17 13h.01" />
    </>
  ),
  heart: <path d="M12 20.3l-7.1-7.1a4.6 4.6 0 0 1 6.5-6.5l.6.6.6-.6a4.6 4.6 0 0 1 6.5 6.5z" />,
  chat: (
    <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v7A2.5 2.5 0 0 1 17.5 15H9l-4.2 3.5c-.5.4-.8.2-.8-.4z" />
  ),
  'trending-up': (
    <>
      <path d="M3 17l6-6 4 4 8-8" />
      <path d="M15 7h6v6" />
    </>
  ),
  fire: (
    <path d="M12 3c.7 2.5-.5 4-1.8 5.3C8.7 9.7 7 11.3 7 14a5 5 0 0 0 10 0c0-1.8-.8-3.3-1.8-4.3-.4 1-.9 1.5-1.7 1.8.8-2.2.2-4.6-1.5-6.5z" />
  ),
  gem: (
    <>
      <path d="M5 9l3-4h8l3 4-7 10z" />
      <path d="M5 9h14" />
      <path d="M9.5 9L12 19M14.5 9L12 19M8 5l1.5 4M16 5l-1.5 4" />
    </>
  ),
  'heart-pulse': (
    <>
      <path d="M12 20.3l-7.1-7.1a4.6 4.6 0 0 1 6.5-6.5l.6.6.6-.6a4.6 4.6 0 0 1 6.5 6.5l-.9.9" />
      <path d="M3.5 13h4l1.5-2.5 2 4 1.5-2.5h4" />
    </>
  ),
  flag: (
    <>
      <path d="M6 21V4.5" />
      <path d="M6 5.5h11l-2.5 3 2.5 3H6z" />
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
  dash: <path d="M5 12h14" />,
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

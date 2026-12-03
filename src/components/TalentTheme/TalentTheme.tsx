'use client';

import { type ReactNode, useState, useSyncExternalStore } from 'react';

import type { TalentTheme as Theme } from '@/domain/talent/talent-theme';

/** A page about two talents (#400): from the first one's page colour to the second's. */
export interface ThemeGradient {
  from: string;
  to: string;
}

export interface TalentThemeProps {
  /** From `talentTheme`, or `pairTheme(…).page`. Null keeps the site's colours. */
  theme: Theme | null;
  /**
   * From `pairTheme`: the document's background runs diagonally from `from` (top left)
   * to `to` (bottom right), fixed to the window so a long page doesn't band.
   */
  gradient?: ThemeGradient | null;
  children: ReactNode;
}

const HEX = /^#[0-9a-f]{6}$/i;

/**
 * `talentTheme` and `pairTheme` only return `#rrggbb` values; a gradient with anything
 * else is left out, so nothing else can end up in the CSS. The gradient is mixed in
 * OKLab where the browser can, as `pairGradientStops` checks it, and in sRGB elsewhere.
 *
 * The gradient is a layer fixed to the window behind everything (`html::before`), not
 * a `fixed` background: iOS Safari ignores `background-attachment: fixed`, and the
 * gradient would then repeat down a long page with a hard edge.
 */
const cssOf = ({ base, accent, onAccent, muted }: Theme, gradient: ThemeGradient | null) => {
  const root = `:root{--hs-page:${base};--hs-accent:${accent};--hs-on-accent:${onAccent};--hs-muted:${muted};--hs-focus:#ffffff}`;
  if (!gradient || !HEX.test(gradient.from) || !HEX.test(gradient.to)) return root;
  const { from, to } = gradient;
  return `${root}html::before{content:"";position:fixed;inset:0;z-index:-1;pointer-events:none;background:linear-gradient(135deg,${from},${to});background:linear-gradient(135deg in oklab,${from},${to})}`;
};

/** React runs this when the page is shown, and its cleanup when Next hides the page. */
const onlyWhileShown = (style: HTMLStyleElement | null) => {
  if (style) style.media = '';
  return () => {
    if (style) style.media = 'not all';
  };
};

const never = () => () => {};

/**
 * The `media` the `<style>` starts with. It is on in the server's HTML, and while
 * React hydrates that, so both agree. Anywhere else it starts off, because Next can
 * first add a page hidden (someone left while it loaded), and then no ref runs.
 * It is kept as state so that React never sets `media` again after the ref has.
 */
function useFirstMedia() {
  const fromServer = useSyncExternalStore(
    never,
    () => false,
    () => true,
  );
  const [media] = useState(fromServer ? undefined : 'not all');
  return media;
}

/**
 * Puts the whole document in a talent's colours, including the nav outside the page.
 *
 * A `<style>` is in the server's HTML, so the colours don't wait for hydration.
 * Next keeps pages you leave in the document but hidden, where a `<style>` would
 * still apply, so it is switched off while hidden (Next's "Preserving UI state"
 * guide, "Global styles"). Each page switches only its own.
 */
export function TalentTheme({ theme, gradient = null, children }: TalentThemeProps) {
  const media = useFirstMedia();
  return (
    <>
      {theme ? (
        <style ref={onlyWhileShown} media={media} data-testid="talent-theme">
          {cssOf(theme, gradient)}
        </style>
      ) : null}
      {children}
    </>
  );
}

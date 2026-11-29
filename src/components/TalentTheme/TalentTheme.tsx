'use client';

import type { ReactNode } from 'react';

import type { TalentTheme as Theme } from '@/domain/talent/talent-theme';

export interface TalentThemeProps {
  /** From `talentTheme`. Null keeps the site's colours. */
  theme: Theme | null;
  children: ReactNode;
}

/** `talentTheme` only returns `#rrggbb` values, so nothing else can end up in the CSS. */
const cssOf = ({ base, accent, onAccent, muted }: Theme) =>
  `:root{--hs-page:${base};--hs-accent:${accent};--hs-on-accent:${onAccent};--hs-muted:${muted};--hs-focus:#ffffff}`;

/** React runs this when the page is shown, and its cleanup when Next hides the page. */
const onlyWhileShown = (style: HTMLStyleElement | null) => {
  if (style) style.media = '';
  return () => {
    if (style) style.media = 'not all';
  };
};

/**
 * Puts the whole document in a talent's colours, including the nav outside the page.
 *
 * A `<style>` is in the server's HTML, so the colours don't wait for hydration.
 * Next keeps pages you leave in the document but hidden, where a `<style>` would
 * still apply, so it is switched off while hidden (Next's "Preserving UI state"
 * guide, "Global styles"). Each page switches only its own.
 */
export function TalentTheme({ theme, children }: TalentThemeProps) {
  return (
    <>
      {theme ? (
        <style ref={onlyWhileShown} data-testid="talent-theme">
          {cssOf(theme)}
        </style>
      ) : null}
      {children}
    </>
  );
}

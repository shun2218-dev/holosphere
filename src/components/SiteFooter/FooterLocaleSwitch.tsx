'use client';

import { usePathname } from 'next/navigation';

import { LocaleSwitch } from '@/components/SiteNav/LocaleSwitch';
import type { Locale } from '@/i18n/config';

export interface FooterLocaleSwitchProps {
  lang: Locale;
  /** The language switch's name. */
  label: string;
}

/** The footer's language switch for a given path: the same page in each language. */
export function FooterLocaleSwitchAt({
  pathname,
  ...props
}: FooterLocaleSwitchProps & { pathname: string }) {
  return <LocaleSwitch lang={props.lang} pathname={pathname} label={props.label} />;
}

/**
 * The footer's language switch on a page: the path comes from the router. It is
 * request-time data on a route whose params are only known then, so it sits in a
 * Suspense boundary of its own (see `SiteFooter`).
 */
export function LiveFooterLocaleSwitch(props: FooterLocaleSwitchProps) {
  return <FooterLocaleSwitchAt {...props} pathname={usePathname()} />;
}

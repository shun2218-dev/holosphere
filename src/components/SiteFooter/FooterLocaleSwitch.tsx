'use client';

import { usePathname } from 'next/navigation';
import { useState } from 'react';

import { LocaleSwitch } from '@/components/SiteNav/LocaleSwitch';
import { PageQuery } from '@/components/SiteNav/PageQuery';
import type { Locale } from '@/i18n/config';

export interface FooterLocaleSwitchProps {
  lang: Locale;
}

/** The footer's language switch for a given path: the same page in the other language. */
export function FooterLocaleSwitchAt({
  lang,
  pathname,
}: FooterLocaleSwitchProps & { pathname: string }) {
  return <LocaleSwitch lang={lang} pathname={pathname} />;
}

/**
 * The footer's language switch on a page: the path and the query come from the router.
 * The path is request-time data on a route whose params are only known then, so it sits
 * in a Suspense boundary of its own (see `SiteFooter`).
 */
export function LiveFooterLocaleSwitch({ lang }: FooterLocaleSwitchProps) {
  const pathname = usePathname();
  const [query, setQuery] = useState('');
  return (
    <>
      <PageQuery onChange={setQuery} />
      <LocaleSwitch lang={lang} pathname={pathname} query={query} />
    </>
  );
}

import localFont from 'next/font/local';

import type { Locale } from '@/i18n/config';
import { SECTION_NAMES, type Section } from '@/i18n/section-names';
import { cn } from '@/utils/cn';

/*
 * Only the four titles use it, so it is loaded here and not in the layout: Next preloads a
 * font on the pages that import it. So `PageHeader`, which other pages use too, must not
 * import this file.
 */
const archivo = localFont({
  // Only the letters A–Z and a–z (`fonts/README.md`).
  src: './fonts/archivo-wide-letters.woff2',
  weight: '600',
  // The file is already this wide: without this the browser may take it for a normal one.
  declarations: [{ prop: 'font-stretch', value: '125%' }],
  fallback: ['sans-serif'],
});

/**
 * How wide each word is in Archivo. It is set, so that the Japanese word doesn't move when the
 * font arrives, whether the fallback is wider or narrower. `e2e/list-pages.spec.ts` compares them with the font.
 */
const WIDTHS: Record<Section, string> = {
  music: 'w-[3.4em]',
  talents: 'w-[4.17em]',
  lives: 'w-[2.96em]',
  tags: 'w-[2.77em]',
};

export interface SectionTitleProps {
  section: Section;
  locale: Locale;
  /** The section's Japanese word, small beside the English one. Not shown in English. */
  label: string;
}

/**
 * The title of a main section, for `PageHeader` (#650): 「Music 楽曲」, or "Music" on the
 * English site. Both words are in the `<h1>`, so both are read out.
 */
export function SectionTitle({ section, locale, label }: SectionTitleProps) {
  const japanese = locale === 'ja';
  return (
    <>
      <span
        // Each word's line is lower than the row's, so no font can change the row's height.
        // `font-semibold` is 500 here: the site's own font stops there.
        className={cn(
          archivo.className,
          'inline-block whitespace-nowrap font-[600] font-stretch-expanded text-[33px] leading-none tracking-[-0.02em] md:text-[54px]',
          WIDTHS[section],
        )}
        lang={japanese ? 'en' : undefined}
        data-testid="section-title"
      >
        {SECTION_NAMES[section]}
      </span>
      {japanese ? (
        <>
          {' '}
          <span className="whitespace-nowrap font-normal text-[15px] leading-none tracking-normal md:text-[18px]">
            {label}
          </span>
        </>
      ) : null}
    </>
  );
}

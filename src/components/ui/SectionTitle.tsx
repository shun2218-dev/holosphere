import { Archivo } from 'next/font/google';

import type { Locale } from '@/i18n/config';
import { SECTION_NAMES, type Section } from '@/i18n/section-names';
import { cn } from '@/utils/cn';

/*
 * Only the four titles use it, so it is loaded here and not in the layout: Next preloads a
 * font on the pages that import it. So `PageHeader`, which other pages use too, must not
 * import this file.
 */
const archivo = Archivo({ subsets: ['latin'], axes: ['wdth'], fallback: ['sans-serif'] });

/**
 * How wide each word is in Archivo, held while the font loads. Without it the Japanese word
 * would move when the font arrives. `e2e/list-pages.spec.ts` compares them with the font.
 */
const WIDTHS: Record<Section, string> = {
  music: 'min-w-[3.4em]',
  talents: 'min-w-[4.17em]',
  lives: 'min-w-[2.96em]',
  tags: 'min-w-[2.77em]',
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

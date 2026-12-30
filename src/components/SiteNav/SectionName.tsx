import type { Locale } from '@/i18n/config';
import { SECTION_NAMES, type Section } from '@/i18n/section-names';

/**
 * A main section's name in the header's and the footer's links: English on both sites. On the
 * Japanese one its Japanese word is read out after it (#650). The link needs `relative`, to
 * keep the hidden word where the link is.
 */
export function SectionName({
  lang,
  section,
  label,
}: {
  lang: Locale;
  section: Section;
  label: string;
}) {
  if (lang !== 'ja') return label;
  return (
    <>
      <span lang="en">{SECTION_NAMES[section]}</span> <span className="sr-only">{label}</span>
    </>
  );
}

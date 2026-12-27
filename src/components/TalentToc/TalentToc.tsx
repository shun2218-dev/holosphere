import { SectionLink } from '@/components/SectionLink/SectionLink';
import type { TocItem } from '@/domain/talent/talent-frame';
import { STICKY_BAND } from '@/utils/sticky-band';

export interface TalentTocProps {
  /** From `talentTocItems`: only the sections with content, in page order. */
  items: readonly TocItem[];
  /** 「このページの目次」 */
  label: string;
}

/**
 * The talent page's table of contents. It sticks to the top of the window while the
 * page scrolls, and wraps onto more lines on a phone. The links scroll smoothly
 * (`SectionLink`), and are plain `#id` links without JavaScript. Nothing when there
 * are no sections.
 */
export function TalentToc({ items, label }: TalentTocProps) {
  if (items.length === 0) return null;
  return (
    <nav
      aria-label={label}
      data-testid="talent-toc"
      // `globals.css` keeps scroll targets clear of it while this is on the page.
      data-talent-toc=""
      // The list's 2px top padding is room for the top edge of a focus ring when this is
      // stuck at the very top of the window.
      className={STICKY_BAND}
    >
      <ul className="flex flex-wrap gap-x-[18px] border-white/18 border-b pt-0.5 text-sm md:gap-x-7">
        {items.map((item) => (
          <li key={item.id}>
            <SectionLink
              section={item.id}
              data-testid={`talent-toc-${item.id}`}
              // The box to tap and the focus ring are `::before`, centred on the text and at
              // least 44px wide. The link itself is only as wide as its text, so a short
              // first label (「歌」) still starts at the page's left edge.
              className="relative flex min-h-11 items-center text-muted underline-offset-4 outline-none before:absolute before:inset-y-0 before:left-1/2 before:w-[max(100%+6px,44px)] before:-translate-x-1/2 before:content-[''] hover:text-ink hover:underline focus-visible:before:outline focus-visible:before:outline-2 focus-visible:before:outline-focus"
            >
              {item.label}
            </SectionLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}

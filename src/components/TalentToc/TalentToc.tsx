import { SectionLink } from '@/components/SectionLink/SectionLink';
import type { TocItem } from '@/domain/talent/talent-frame';
import { STICKY_BAND } from '@/utils/sticky-band';

export interface TalentTocProps {
  /** From `talentTocItems`: only the sections on the page, in page order. */
  items: readonly TocItem[];
  /** 「このページの目次」 */
  label: string;
}

/**
 * The talent page's table of contents. It sticks to the top of the window while the
 * page scrolls, and wraps onto more lines on a phone. The links scroll smoothly
 * (`SectionLink`), and are plain `#id` links without JavaScript. Nothing when there
 * are no sections: a list of links to nowhere (#529).
 */
export function TalentToc({ items, label }: TalentTocProps) {
  if (items.length === 0) return null;
  return (
    <nav
      aria-label={label}
      data-testid="talent-toc"
      // `globals.css` keeps scroll targets clear of it while this is on the page.
      data-talent-toc=""
      // 20px between labels keeps the 44px box of 「歌」 off the one of 「ライブ」.
      // The list's 2px top padding is room for the top edge of a focus ring when this is
      // stuck at the very top of the window.
      className={STICKY_BAND}
    >
      <ul className="flex flex-wrap gap-x-5 border-white/18 border-b pt-0.5 text-sm md:gap-x-7">
        {items.map((item) => (
          <li key={item.id}>
            <SectionLink
              section={item.id}
              data-testid={`talent-toc-${item.id}`}
              // `focus-box`: a short first label (「歌」) still starts at the page's left edge.
              className="focus-box flex text-muted underline-offset-4 hover:text-ink hover:underline"
            >
              {item.label}
            </SectionLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}

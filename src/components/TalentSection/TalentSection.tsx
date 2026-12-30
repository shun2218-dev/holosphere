import Link from 'next/link';

import { LinkPendingRing } from '@/components/LinkPendingRing/LinkPendingRing';
import { TalentCard, type TalentCardProps } from '@/components/TalentCard/TalentCard';
import { Icon } from '@/components/ui/Icon';
import { LIST_WALL } from '@/components/ui/list-page';

/** Three, four, then six in a row. From `md` as wide as the search field (#641). */
export const TALENT_GRID = `grid grid-cols-3 gap-x-0.5 gap-y-[18px] sm:grid-cols-4 sm:gap-x-1 sm:gap-y-8 lg:grid-cols-6 ${LIST_WALL}`;

export interface TalentSectionProps {
  /** The heading's ID, unique on the page. */
  id: string;
  heading: string;
  /** The branch's own page: the heading leads there. */
  href?: string;
  /** How many people are in this section, such as 「11人」. */
  count: string;
  /** In display order. */
  cards: readonly TalentCardProps[];
}

/**
 * One section of `/talents`: a branch, or the people who graduated or ended their
 * activities. Both look the same. With nobody in it, it shows
 * nothing, on purpose (#338, #529): a filter empties many sections at once, and the page
 * says so when nobody at all is left.
 */
export function TalentSection({ id, heading, href, count, cards }: TalentSectionProps) {
  if (cards.length === 0) return null;
  const title = (
    <>
      {heading}{' '}
      <span
        data-testid="talent-section-count"
        className="ml-1 font-normal text-[15px] text-muted tracking-normal"
      >
        {count}
      </span>
    </>
  );
  return (
    <section aria-labelledby={id}>
      <h2
        id={id}
        className="pb-3 font-light text-[28px] leading-[1.3] tracking-[-0.03em] md:pb-4 md:text-4xl"
      >
        {href ? (
          <Link
            href={href}
            className="relative inline-block hover:text-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-4"
          >
            {title}
            <Icon
              name="arrow-right"
              className="ml-1.5 align-[-0.125em] text-[15px] text-muted tracking-normal"
            />
            <LinkPendingRing />
          </Link>
        ) : (
          title
        )}
      </h2>
      <ul className={TALENT_GRID}>
        {cards.map((card) => (
          <li key={card.talent.id} className="min-w-0">
            <TalentCard {...card} />
          </li>
        ))}
      </ul>
    </section>
  );
}

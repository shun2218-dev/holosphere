import { TalentCard, type TalentCardProps } from '@/components/TalentCard/TalentCard';
import { cn } from '@/utils/cn';

/** For everything on `/talents` except the pictures, which reach the edges. */
export const TALENT_GUTTER = 'px-5 md:px-10';

/** Three, four, then six in a row. */
export const TALENT_GRID =
  'grid grid-cols-3 gap-x-0.5 gap-y-[18px] sm:grid-cols-4 sm:gap-x-1 sm:gap-y-8 lg:grid-cols-6';

export interface TalentSectionProps {
  /** The heading's ID, unique on the page. */
  id: string;
  heading: string;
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
export function TalentSection({ id, heading, count, cards }: TalentSectionProps) {
  if (cards.length === 0) return null;
  return (
    <section aria-labelledby={id}>
      <h2
        id={id}
        className={cn(
          TALENT_GUTTER,
          'pb-3 font-light text-[28px] leading-[1.3] tracking-[-0.03em] md:pb-4 md:text-4xl',
        )}
      >
        {heading}{' '}
        <span className="ml-1 font-normal text-[15px] text-muted tracking-normal">{count}</span>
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

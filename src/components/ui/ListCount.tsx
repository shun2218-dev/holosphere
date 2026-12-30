import type { Locale } from '@/i18n/config';
import { cn } from '@/utils/cn';
import { fillTemplate } from '@/utils/template';

export interface ListCountProps {
  count: number;
  /** The count with its unit: 「1本」, "1 video". */
  one: string;
  /** The same with `{count}`: 「{count}本」. */
  other: string;
  /** What the list is sorted by: 「新しい順」. */
  order: string;
  locale: Locale;
  className?: string;
}

/**
 * How many things a list has and their order, right above it (#650): 「2,380本　新しい順」.
 * Nothing for an empty list, which says so itself.
 */
export function ListCount({ count, one, other, order, locale, className }: ListCountProps) {
  if (count === 0) return null;
  const number = new Intl.NumberFormat(locale).format(count);
  return (
    <p
      className={cn('flex flex-wrap gap-x-3 text-[15px] leading-6', className)}
      data-testid="list-count"
    >
      <span className="tabular-nums">
        {count === 1 ? one : fillTemplate(other, { count: number })}
      </span>
      <span className="text-muted">{order}</span>
    </p>
  );
}

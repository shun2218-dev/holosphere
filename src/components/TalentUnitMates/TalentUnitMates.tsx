import Link from 'next/link';

import { TalentAvatar, type TalentAvatarProps } from '@/components/TalentAvatar/TalentAvatar';
import { Icon } from '@/components/ui/Icon';
import { talentNameColor } from '@/domain/talent/talent-theme';
import { cn } from '@/utils/cn';

export interface UnitMate {
  id: string;
  name: string;
  /** Their colour (hex). */
  color: string;
  href: string;
  picture?: TalentAvatarProps['picture'];
  /** Already formatted: 「2026年9月24日デビュー」. */
  debut: string;
  /** Without the year, for the narrow pictures on a phone: 「9月24日デビュー」. */
  debutShort: string;
}

export interface TalentUnitMatesProps {
  /** 「JP アソビ★まわり隊！のほかの3人」 */
  heading: string;
  /** The others in their unit or generation, in roster order. Hidden when empty. */
  mates: readonly UnitMate[];
  /** The whole unit on `/talents`: 「JP アソビ★まわり隊！の4人を一覧で見る」. */
  all: {
    label: string;
    /** The unit's name as it is in `label`: 「JP アソビ★まわり隊！」. Kept on one line. */
    group: string;
    href: string;
  };
  /**
   * `list`: a row per person with a round avatar, for the PC summary column.
   * `grid`: three pictures in a row, for a phone.
   */
  layout: 'list' | 'grid';
  /** Unique on the page. */
  headingId: string;
}

const FOCUS =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-4';

/**
 * The people a new talent debuted with (#427), on their page: a way to the rest of
 * the unit. In roster order, never by a number. Hidden for everyone else, on purpose
 * (#529): it is only for new talents, so nothing is missing.
 */
export function TalentUnitMates({ heading, mates, all, layout, headingId }: TalentUnitMatesProps) {
  if (mates.length === 0) return null;
  const isList = layout === 'list';
  const [beforeGroup = '', ...afterGroup] = all.label.split(all.group);
  return (
    <section aria-labelledby={headingId} data-testid={`talent-unit-mates-${layout}`}>
      <h2
        id={headingId}
        className={cn(
          'break-keep [overflow-wrap:anywhere]',
          isList ? 'mb-1 text-[15px]' : 'mb-4 font-light text-[22px]',
        )}
      >
        {heading}
      </h2>
      <ul className={isList ? 'flex flex-col' : 'grid grid-cols-3 gap-3 sm:grid-cols-4'}>
        {mates.map((mate) => (
          <li
            key={mate.id}
            className={cn('min-w-0', isList && 'border-white/14 border-t first:border-t-0')}
          >
            <Link
              href={mate.href}
              data-testid={`talent-unit-mate-${mate.id}`}
              className={cn(
                'group',
                FOCUS,
                isList ? 'flex min-h-16 items-center gap-3 py-2' : 'block',
              )}
            >
              <TalentAvatar
                picture={mate.picture}
                color={mate.color}
                size={isList ? 'md' : 'tile'}
              />
              <span className={cn('block min-w-0', !isList && 'mt-2')}>
                <span
                  className="block break-keep text-[15px] leading-[1.4] underline-offset-4 [overflow-wrap:anywhere] group-hover:underline"
                  style={{ color: talentNameColor(mate.color) ?? undefined }}
                >
                  {mate.name}
                </span>
                <span
                  className={cn(
                    'block text-muted leading-[1.6]',
                    // A little smaller under the pictures, so it fits on the narrowest phone.
                    isList ? 'text-xs' : 'text-[11px] sm:text-xs',
                  )}
                >
                  {isList ? mate.debut : mate.debutShort}
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <Link
        href={all.href}
        data-testid={`talent-unit-all-${layout}`}
        className={cn(
          'mt-3 inline-flex min-h-11 items-center text-sm underline decoration-white/40 underline-offset-4 hover:text-accent',
          FOCUS,
        )}
      >
        {/* The label can fill the 240px column. A line can break at the 「★」 in a unit's
            name, so the name is a box of its own: it moves to the next line whole, and
            breaks only when it is wider than the column. A box doesn't get the link's
            underline, so it draws the same one. The arrow stays with the last word. */}
        <span className="break-keep [overflow-wrap:anywhere]">
          {beforeGroup}
          <span className="inline-block underline decoration-white/40">{all.group}</span>
          {afterGroup.join(all.group)}
          <span className="whitespace-nowrap">
            {'\u2060'}
            <Icon name="arrow-right" className="ml-1" />
          </span>
        </span>
      </Link>
    </section>
  );
}

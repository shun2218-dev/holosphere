import Link from 'next/link';

import { Icon, type IconName } from '@/components/ui/Icon';
import { cn } from '@/utils/cn';

/**
 * One signpost on the home hub (epic #222, issue #225): a whole-card link into
 * a section, with a line-art glyph, the section name, and a sentence saying what
 * is actually there.
 *
 * A pure Server Component and a single `<a>` — no stretched-link trickery needed
 * because nothing else in the card is interactive. The glyph is `aria-hidden`
 * (Icon's default): the section name always carries the meaning.
 */
export interface SectionCardProps {
  href: string;
  /** Section name — the card's accessible name. */
  title: string;
  /** One sentence on what the section holds. */
  body: string;
  icon: IconName;
  className?: string;
}

export function SectionCard({ href, title, body, icon, className }: SectionCardProps) {
  return (
    <Link
      href={href}
      data-testid={`section-card-${icon}`}
      className={cn(
        'group flex h-full flex-col gap-2 rounded-2xl border border-line bg-surface p-5 transition hover:border-focus/40 hover:bg-inset focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus motion-reduce:transition-none',
        className,
      )}
    >
      <span className="flex items-center gap-2 font-semibold text-base text-ink">
        <Icon name={icon} size="md" className="text-accent" />
        {title}
      </span>
      <span className="text-sm text-muted leading-relaxed">{body}</span>
      {/* No `size`: the default 1em keeps the arrow tracking the card's text. */}
      <Icon
        name="arrow-right"
        className="mt-auto text-accent/80 transition group-hover:translate-x-0.5 group-hover:text-accent motion-reduce:transition-none"
      />
    </Link>
  );
}

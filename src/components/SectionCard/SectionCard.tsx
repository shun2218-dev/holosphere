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
        'group flex h-full flex-col gap-2 rounded-2xl border border-white/10 bg-white/[0.03] p-5 transition hover:border-fuchsia-400/40 hover:bg-white/[0.06] focus-visible:outline focus-visible:outline-2 focus-visible:outline-fuchsia-400 motion-reduce:transition-none',
        className,
      )}
    >
      <span className="flex items-center gap-2 font-semibold text-base text-white/90 group-hover:text-white">
        <Icon name={icon} className="h-5 w-5 text-fuchsia-300" />
        {title}
      </span>
      <span className="text-sm text-white/55 leading-relaxed">{body}</span>
      {/* No size class: Icon defaults to 1em, so the arrow tracks the card's
          text size. A `h-4`-style override would be dead anyway — `cn` does not
          merge conflicting utilities and the 1em default wins (see #233). */}
      <Icon
        name="arrow-right"
        className="mt-auto text-fuchsia-300/80 transition group-hover:translate-x-0.5 motion-reduce:transition-none"
      />
    </Link>
  );
}

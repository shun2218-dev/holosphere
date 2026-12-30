import { SectionLink } from '@/components/SectionLink/SectionLink';
import { Icon } from '@/components/ui/Icon';

export interface BranchTocProps {
  /** Only the sections that are on the page, in page order. */
  items: readonly { id: string; label: string }[];
  /** 「このページの目次」 */
  label: string;
}

/**
 * Links down to what is after a branch's groups, which are long on a phone (#651). Nothing
 * when none of those sections is on the page: links to nowhere (#529).
 */
export function BranchToc({ items, label }: BranchTocProps) {
  if (items.length === 0) return null;
  return (
    <nav aria-label={label} className="mt-2 md:mt-3" data-testid="branch-toc">
      <ul className="flex flex-wrap gap-x-6">
        {items.map(({ id, label }) => (
          <li key={id}>
            <SectionLink section={id} className="focus-box flex hover:text-accent">
              {/* A border, because an underline would stop at the arrow. */}
              <span className="flex items-center gap-1 border-white/40 border-b leading-[1.75]">
                <Icon name="arrow-down" />
                {label}
              </span>
            </SectionLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}

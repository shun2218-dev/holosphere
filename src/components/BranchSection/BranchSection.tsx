import Link from 'next/link';
import type { ReactNode } from 'react';

export interface BranchSectionProps {
  /** The section's id, for `BranchToc`. */
  id: string;
  heading: string;
  /** What is in it and in which order, under the heading. */
  note?: string;
  /** Where the rest is, under the list. */
  more?: { label: string; href: string };
  /** The first one, right under the top of the page. */
  first?: boolean;
  children: ReactNode;
}

/** One section of a branch's page (#651): a short name, a note, then a list without a box. */
export function BranchSection({
  id,
  heading,
  note,
  more,
  first = false,
  children,
}: BranchSectionProps) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-heading`}
      className={first ? 'mt-[42px]' : 'mt-[52px] md:mt-[72px]'}
      data-testid={`branch-${id}`}
    >
      <h2
        id={`${id}-heading`}
        className="font-light text-[1.75rem] leading-[1.3] tracking-[-0.03em] md:text-[2.5rem]"
      >
        {heading}
      </h2>
      {note ? <p className="mt-1.5 text-muted text-sm">{note}</p> : null}
      <div className="mt-5">{children}</div>
      {more ? (
        <Link
          href={more.href}
          className="mt-3 inline-flex min-h-11 items-center underline decoration-1 decoration-white/40 underline-offset-[6px] hover:text-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus"
        >
          {more.label}
        </Link>
      ) : null}
    </section>
  );
}

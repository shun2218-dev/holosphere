import Link from 'next/link';

import type { LivePerson } from '@/domain/view/live';

export interface LivePersonNameProps {
  person: LivePerson;
  /** The link's look, which depends on the text around it. */
  className: string;
}

/** The name of someone at a live. It opens their page when they are in the roster. */
export function LivePersonName({ person, className }: LivePersonNameProps) {
  if (person.id === null) return person.name;
  return (
    <Link href={person.href} className={className}>
      {person.name}
    </Link>
  );
}

import Link from 'next/link';

export interface TalentMatchesProps {
  heading: string;
  /** In roster order (branch, generation, debut, roster file), never by any metric. */
  talents: readonly { id: string; name: string; color: string; href: string }[];
}

/**
 * Talents whose name matches a search. Hidden when none do, on purpose (#529): most searches
 * are for a song, and the list of videos below says when it is empty too.
 */
export function TalentMatches({ heading, talents }: TalentMatchesProps) {
  if (talents.length === 0) return null;
  return (
    <section aria-labelledby="talent-matches" data-testid="talent-matches">
      <h2 id="talent-matches" className="font-light text-2xl tracking-[-0.02em]">
        {heading}
      </h2>
      <ul className="mt-2 flex flex-wrap gap-x-8">
        {talents.map((talent) => (
          <li key={talent.id}>
            <Link
              href={talent.href}
              className="flex min-h-12 items-center gap-3 font-light text-[22px] hover:text-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus"
            >
              <span
                aria-hidden="true"
                className="h-6 w-1 rounded-full"
                style={{ backgroundColor: talent.color }}
              />
              {talent.name}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

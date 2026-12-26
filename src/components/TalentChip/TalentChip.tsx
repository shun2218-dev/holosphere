import Link from 'next/link';

import type { TalentRef } from '@/domain/view/refs';
import { cn } from '@/utils/cn';

export interface TalentChipProps {
  /** The talent being shown — see `src/domain/view/refs.ts`. */
  talent: TalentRef;
  className?: string;
}

/**
 * A talent's inline identity: the brand-color dot plus the display name,
 * linking to that talent's page whenever the ref carries an `href`.
 *
 * This markup was hand-repeated in every board that mentions a talent, which is
 * why the same object looked — and behaved — differently depending on where you
 * met it: eight boards rendered a talent's full identity while offering no way
 * to open them, so the only navigation a screen full of talents offered was
 * off-site (`docs/OOUI_MODEL.md` §1).
 *
 * Without an `href` it degrades to plain text rather than a dead link, which is
 * what a talent's own page wants — and what an unknown, un-rostered host gets,
 * since there is no page to send anyone to.
 *
 * The dot is `aria-hidden`: it encodes the same identity the name already
 * carries, so announcing it would be noise.
 */
export function TalentChip({ talent, className }: TalentChipProps) {
  const body = (
    <>
      <span
        aria-hidden="true"
        className="inline-block h-2 w-2 shrink-0 rounded-full"
        style={{ backgroundColor: talent.color }}
      />
      <span className="truncate">{talent.name}</span>
    </>
  );

  const shared = cn('flex items-center gap-1.5 text-sm text-muted', className);

  if (!talent.href) {
    return <span className={shared}>{body}</span>;
  }

  return (
    <span className={shared}>
      {/* Deliberately no `data-testid`: the same talent legitimately appears in
          several rows of one board, so a per-id test id would not be unique.
          Tests target the link by its accessible name (the talent's name). */}
      <Link
        href={talent.href}
        className="flex min-w-0 items-center gap-1.5 transition hover:text-white hover:underline motion-reduce:transition-none"
      >
        {body}
      </Link>
    </span>
  );
}

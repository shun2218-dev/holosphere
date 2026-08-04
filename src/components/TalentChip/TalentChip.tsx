import type { ReactNode } from 'react';

import type { TalentRef } from '@/domain/view/refs';
import { cn } from '@/utils/cn';

export interface TalentChipProps {
  /** The talent being shown — see `src/domain/view/refs.ts`. */
  talent: TalentRef;
  /** Extra content on the same line, after the name (e.g. a "first aired 3 days ago" note). */
  children?: ReactNode;
  className?: string;
}

/**
 * A talent's inline identity: the brand-color dot plus the display name.
 *
 * This exact markup was hand-repeated in every board that mentions a talent
 * (`NowRising`, `Comeback`, `CrystalBall`, `CrossBranchCovers`, …), which is
 * why the same object could look — and behave — differently depending on the
 * board. One definition site also means Phase 2 can make the chip navigate to
 * the talent everywhere at once (`docs/OOUI_MODEL.md` §4).
 *
 * The dot is `aria-hidden`: it encodes the same identity the name already
 * carries, so announcing it would be noise.
 */
export function TalentChip({ talent, children, className }: TalentChipProps) {
  return (
    <span className={cn('flex items-center gap-1.5 text-xs text-white/55', className)}>
      <span
        aria-hidden="true"
        className="inline-block h-2 w-2 shrink-0 rounded-full"
        style={{ backgroundColor: talent.color }}
      />
      <span className="truncate">{talent.name}</span>
      {children}
    </span>
  );
}

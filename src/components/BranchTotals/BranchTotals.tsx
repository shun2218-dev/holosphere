export interface BranchTotal {
  id: string;
  /** 「配信・動画」 */
  label: string;
  /** Already formatted: 「70,857本」, 「161,277時間」. */
  value: string;
}

export interface BranchTotalsProps {
  totals: readonly BranchTotal[];
  /** What the numbers include (#555). */
  note: string;
  /** Names the part for screen readers. */
  label: string;
}

/**
 * The branch's own totals, small, at the end of its page (#651). About the branch, never
 * about one person. A value never breaks inside (#457).
 */
export function BranchTotals({ totals, note, label }: BranchTotalsProps) {
  return (
    <section
      aria-label={label}
      className="mt-[52px] border-line border-t pt-5 md:mt-[72px]"
      data-testid="branch-totals"
    >
      <dl className="flex flex-col gap-x-11 gap-y-1.5 md:flex-row md:flex-wrap">
        {totals.map(({ id, label, value }) => (
          <div key={id} className="flex flex-wrap items-baseline gap-x-3">
            <dt className="text-muted text-sm">{label}</dt>
            <dd
              className="whitespace-nowrap font-light text-[1.375rem] tabular-nums tracking-[-0.02em] md:text-[1.75rem]"
              data-testid={`branch-total-${id}`}
            >
              {value}
            </dd>
          </div>
        ))}
      </dl>
      <p className="mt-2 text-muted text-sm">{note}</p>
    </section>
  );
}

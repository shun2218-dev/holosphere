import { Card } from '@/components/ui/Card';

export interface BranchStat {
  id: string;
  /** 「活動中の人数」 */
  label: string;
  /** Already formatted: `212`, `81,234`, `159,816時間`. */
  value: string;
  /** Small, under the value: what the number includes (#555). */
  note?: string;
}

export interface BranchStatsProps {
  stats: readonly BranchStat[];
  /** Names the row for screen readers. */
  ariaLabel: string;
}

/**
 * The branch page's numbers: members, streams and airtime. In a row of three from
 * `lg`, as the member cards under them are; one under the other below that, so a total
 * such as 「159,816時間」 fits its card at 320px (#457). A value never breaks inside.
 */
export function BranchStats({ stats, ariaLabel }: BranchStatsProps) {
  return (
    <section
      className="grid grid-cols-1 gap-4 lg:grid-cols-3"
      aria-label={ariaLabel}
      data-testid="branch-stats"
    >
      {stats.map((stat) => (
        <Card key={stat.id}>
          <p className="text-xs uppercase tracking-wide text-muted">{stat.label}</p>
          <p
            className="mt-1 whitespace-nowrap text-2xl font-semibold tabular-nums"
            data-testid={`branch-stat-${stat.id}`}
          >
            {stat.value}
          </p>
          {stat.note ? <p className="mt-1 text-muted text-xs leading-[1.8]">{stat.note}</p> : null}
        </Card>
      ))}
    </section>
  );
}

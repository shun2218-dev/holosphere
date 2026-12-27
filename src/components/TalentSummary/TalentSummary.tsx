import Link from 'next/link';
import { Fragment, type ReactNode } from 'react';

import { TalentAvatar, type TalentAvatarProps } from '@/components/TalentAvatar/TalentAvatar';
import { talentNameColor } from '@/domain/talent/talent-theme';

export interface TalentStat {
  /** What the number counts, in words: 「この90日の再生」. */
  label: string;
  /** Already formatted: `+4,977`, `1,144`, or `—`. */
  value: string;
  /** Smaller, after the value: 「万回」. May be empty. */
  unit: string;
  /** Small, under the value: what the number includes (#555). */
  note?: string;
}

export interface SummaryCollaborator {
  id: string;
  name: string;
  /** Their colour (hex). */
  color: string;
  href: string;
  picture?: TalentAvatarProps['picture'];
  /** Already formatted: 「640回」. */
  count: string;
}

export interface TalentSummaryProps {
  name: string;
  /** Their colour (hex), for the avatar when there is no picture. */
  color: string;
  picture?: TalentAvatarProps['picture'];
  stats: readonly TalentStat[];
  /** Names the list of numbers for screen readers. */
  statsLabel: string;
  /**
   * Under the numbers, why one shows 「集計中」 (#427): since when their views have
   * been recorded. Null otherwise.
   */
  statsNote?: string | null;
  /** Under the numbers, for a talent who shares their channel: what is in them (#532). */
  channelNote?: string | null;
  /** At most five, most shared first. */
  collaborators: readonly SummaryCollaborator[];
  collaboratorsHeading: string;
  /** 「動画は…まで取り込み済み」 and 「再生数は…に更新」, one per line. */
  note: readonly string[];
  /** 「まとめ」 */
  label: string;
  /** After who they stream with: the rest of a new talent's unit (#427). */
  children?: ReactNode;
}

/**
 * The left column of a talent's page on a PC: who it is, the numbers, who they
 * stream with most, and how fresh the data is. The page shows it from `lg`; a phone
 * gets the numbers under the hero (`TalentStatRow`) and the note at the end.
 */
export function TalentSummary({
  name,
  color,
  picture,
  stats,
  statsLabel,
  statsNote = null,
  channelNote = null,
  collaborators,
  collaboratorsHeading,
  note,
  label,
  children,
}: TalentSummaryProps) {
  return (
    <aside aria-label={label} data-testid="talent-summary" className="flex flex-col gap-7">
      <div className="flex items-center gap-3">
        <TalentAvatar picture={picture} color={color} />
        <span className="min-w-0 break-keep text-[17px] text-accent [overflow-wrap:anywhere]">
          {name}
        </span>
      </div>
      <dl aria-label={statsLabel} className="flex flex-col gap-4">
        {stats.map((stat) => (
          <div key={stat.label}>
            <dt className="text-[13px] text-muted">{stat.label}</dt>
            <dd className="font-light text-[30px] tabular-nums leading-[1.3] tracking-[-0.03em]">
              {stat.value}
              {stat.unit ? <span className="text-[15px] tracking-normal">{stat.unit}</span> : null}
            </dd>
            {stat.note ? <dd className="text-muted text-xs leading-[1.8]">{stat.note}</dd> : null}
          </div>
        ))}
      </dl>
      {statsNote ? (
        <p data-testid="talent-stats-note" className="-mt-3 text-muted text-xs leading-[1.8]">
          {statsNote}
        </p>
      ) : null}
      {channelNote ? (
        <p data-testid="talent-channel-note" className="-mt-3 text-muted text-xs leading-[1.8]">
          {channelNote}
        </p>
      ) : null}
      {collaborators.length > 0 ? (
        <div>
          <p className="mb-2.5 text-[13px] text-muted">{collaboratorsHeading}</p>
          <ul>
            {collaborators.map((c) => (
              <li key={c.id}>
                <Link
                  href={c.href}
                  data-testid={`summary-collaborator-${c.id}`}
                  className="flex min-h-11 items-center gap-2.5 underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus"
                >
                  <TalentAvatar picture={c.picture} color={c.color} size="sm" />
                  <span
                    className="min-w-0 flex-1 break-keep [overflow-wrap:anywhere]"
                    style={{ color: talentNameColor(c.color) ?? undefined }}
                  >
                    {c.name}
                  </span>
                  <span className="shrink-0 text-[13px] text-muted tabular-nums">{c.count}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {children}
      {note.length > 0 ? (
        <p data-testid="talent-data-note" className="text-muted text-xs leading-[1.8]">
          {note.map((line, index) => (
            <Fragment key={line}>
              {index > 0 ? <br /> : null}
              {line}
            </Fragment>
          ))}
        </p>
      ) : null}
    </aside>
  );
}

export interface TalentStatRowProps {
  /** Three short ones. */
  stats: readonly TalentStat[];
  label: string;
  /** Under the row: why a number shows 「集計中」 (#427). */
  note?: string | null;
  /** Under the row, for a talent who shares their channel (#532). */
  channelNote?: string | null;
}

/** The numbers in a row of three, under the hero on a phone. */
export function TalentStatRow({
  stats,
  label,
  note = null,
  channelNote = null,
}: TalentStatRowProps) {
  const row = (
    <dl aria-label={label} data-testid="talent-stat-row" className="grid grid-cols-3 gap-2">
      {stats.map((stat) => (
        <div key={stat.label} className="flex min-w-0 flex-col-reverse justify-end">
          {/* 「自分の配信・動画」 doesn't fit one line at 320px: it breaks after 「・」. */}
          <dt className="break-keep text-muted text-xs [overflow-wrap:anywhere]">{stat.label}</dt>
          <dd className="font-light text-2xl tabular-nums leading-[1.3] tracking-[-0.03em]">
            {stat.value}
            {stat.unit ? <span className="text-xs tracking-normal">{stat.unit}</span> : null}
          </dd>
        </div>
      ))}
    </dl>
  );
  if (!note && !channelNote) return row;
  return (
    <div>
      {row}
      {note ? (
        <p data-testid="talent-stat-row-note" className="mt-2 text-muted text-xs leading-[1.8]">
          {note}
        </p>
      ) : null}
      {channelNote ? (
        <p
          data-testid="talent-stat-row-channel-note"
          className="mt-2 text-muted text-xs leading-[1.8]"
        >
          {channelNote}
        </p>
      ) : null}
    </div>
  );
}

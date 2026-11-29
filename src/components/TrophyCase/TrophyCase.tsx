import type { IconName } from '@/components/ui/Icon';
import type { TalentMilestone } from '@/db/mappers';
import type { Locale } from '@/i18n/config';
import type { Dictionary } from '@/i18n/types';

import { type TrophyCardData, TrophyGrid } from './TrophyGrid';

/**
 * Trophy Case (UI_SPEC §3.1) — a Persona A, Talent-Detail grid of celebratory
 * milestone cards built from `talent_milestones`. A plain Server Component: it
 * formats each row (locale-aware) into serializable card data and hands it to the
 * {@link TrophyGrid} client island for the framer-motion micro-interactions.
 *
 * No-shaming guardrail (UI_SPEC principle 1): every card celebrates the talent
 * against **their own history** — never a cross-talent rank. A talent with no
 * qualifying milestone gets an encouraging empty state ("more to come"), never a
 * zero or a deficit. A hidden datum renders as "—", never a fabricated 0
 * (principle 3). `computedAt` is surfaced as "data as of …" provenance.
 */
export type TrophyCaseLabels = Dictionary['trophyCase'];

export interface TrophyCaseProps {
  milestones: TalentMilestone[];
  /** Locale-resolved strings. Defaults to English so the component stands alone. */
  labels?: TrophyCaseLabels;
  /** Active locale — drives `Intl` number/date formatting. */
  locale?: Locale;
  /**
   * Talent name — enables the per-card Share button (UI_SPEC §3.7). Omitted in
   * standalone/test usage, where no share affordance is rendered.
   */
  talentName?: string;
  className?: string;
}

const DEFAULT_LABELS: TrophyCaseLabels = {
  dataAsOf: 'Data as of {date}',
  empty: 'More milestones to come — this trophy case fills in as the streams add up.',
  views: 'views',
  achieved: 'Achieved {date}',
  watchStream: 'Watch the stream',
  ariaGroup: 'Milestones',
  share: 'Share',
  shareAria: 'Share “{label}”',
  shareText: '{name} — {label}',
};

/**
 * Per-kind presentation. The kinds are defined by the analytics job
 * (`src/scripts/_milestones.ts`); an unknown/new kind falls back to a neutral
 * style so a future milestone type can never break the page.
 */
const KIND_STYLE: Record<string, { icon: IconName; accent: string }> = {
  most_viewed_stream: { icon: 'trophy', accent: '#fbbf24' }, // gold
  nth_game_stream: { icon: 'gamepad', accent: '#38bdf8' }, // sky
};
const DEFAULT_STYLE: { icon: IconName; accent: string } = {
  icon: 'medal',
  accent: 'var(--hs-accent)', // the talent's colour on their page
};

/** Replace `{token}` placeholders in a dictionary string. */
function fill(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, key) => String(vars[key] ?? ''));
}

function formatCount(value: number, locale: Locale): string {
  return new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 1 }).format(
    value,
  );
}

function formatDate(iso: string, locale: Locale): string {
  return new Intl.DateTimeFormat(locale, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(new Date(iso));
}

function toCard(m: TalentMilestone, labels: TrophyCaseLabels, locale: Locale): TrophyCardData {
  const style = KIND_STYLE[m.kind] ?? DEFAULT_STYLE;
  // Only the most-viewed milestone surfaces a numeric datum (the view count); the
  // others carry their N inside the label. A hidden count renders "—", never 0.
  const valueText =
    m.kind === 'most_viewed_stream'
      ? m.value != null
        ? `${formatCount(m.value, locale)} ${labels.views}`
        : '—'
      : null;
  const caption = m.achievedAt
    ? fill(labels.achieved, { date: formatDate(m.achievedAt, locale) })
    : null;
  const href = m.streamId ? `https://www.youtube.com/watch?v=${m.streamId}` : null;
  const linkLabel = `${m.label}${valueText && valueText !== '—' ? `, ${valueText}` : ''} — ${labels.watchStream}`;
  return {
    key: m.kind,
    icon: style.icon,
    label: m.label,
    valueText,
    caption,
    href,
    linkLabel,
    accent: style.accent,
  };
}

export function TrophyCase({
  milestones,
  labels = DEFAULT_LABELS,
  locale = 'en',
  talentName,
  className,
}: TrophyCaseProps) {
  if (milestones.length === 0) {
    return (
      <figure className={className} data-testid="trophy-case">
        <p className="py-8 text-center text-sm text-muted" data-testid="trophy-case-empty">
          {labels.empty}
        </p>
      </figure>
    );
  }

  const cards = milestones.map((m) => toCard(m, labels, locale));
  // "Data as of" = the most recent compute time across the shown milestones. ISO-8601
  // strings (always UTC `Z`) compare correctly lexicographically.
  const latest = milestones.reduce(
    (max, m) => (m.computedAt > max ? m.computedAt : max),
    milestones[0].computedAt,
  );

  return (
    <figure className={className} data-testid="trophy-case">
      <TrophyGrid
        cards={cards}
        ariaLabel={labels.ariaGroup}
        talentName={talentName}
        shareLabel={labels.share}
        shareAriaTemplate={labels.shareAria}
        shareTextTemplate={labels.shareText}
      />
      <figcaption className="mt-4 text-xs text-muted" data-testid="trophy-case-as-of">
        {fill(labels.dataAsOf, { date: formatDate(latest, locale) })}
      </figcaption>
    </figure>
  );
}

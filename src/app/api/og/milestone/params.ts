/**
 * Parameter parsing for the dynamic milestone OG image (`GET /api/og/milestone`,
 * UI_SPEC §3.7 "polish & share"). Kept in its own module — pure, no `next/og` import —
 * so the validation is unit-testable without spinning up Satori (mirrors how the ingest
 * route splits `schema.ts` from `route.ts`).
 *
 * The image is public and built straight from query params, so every field is
 * **clamped and whitelisted**: lengths are bounded (an over-long value can't blow the
 * layout or the rendering cost), and `kind` is narrowed to the known milestone kinds —
 * an unknown kind falls back to the neutral brand style rather than trusting the input.
 * `label` accepts a `title` alias so `/api/og/milestone?title=…` works as a bare smoke
 * test.
 */

import type { Locale } from '@/i18n/config';

export const MILESTONE_OG_SIZE = { width: 1200, height: 630 } as const;

export interface MilestoneOgParams {
  /** Talent name (may be empty — the card then omits the name line). */
  name: string;
  /** Headline milestone text (never empty — a neutral fallback guarantees a card). */
  label: string;
  /** Formatted datum, e.g. "1.2M views"; `null` when the kind carries none. */
  value: string | null;
  /** Normalized milestone kind, or `'default'` for anything unrecognized. */
  kind: string;
  /** Accent hex for the kind. */
  accent: string;
  /** Short uppercase brand tag shown in the pill. */
  tag: string;
  /** For the line at the bottom. URLs shared before `lang` existed get English. */
  lang: Locale;
}

const NAME_MAX = 60;
const LABEL_MAX = 90;
const VALUE_MAX = 24;

/** Per-kind presentation of the share card for a milestone record. */
const KIND_STYLE: Record<string, { accent: string; tag: string }> = {
  most_viewed_stream: { accent: '#fbbf24', tag: 'TOP STREAM' }, // gold
  nth_game_stream: { accent: '#38bdf8', tag: 'MILESTONE' }, // sky
};
const DEFAULT_STYLE = { accent: '#8fe3ff', tag: 'MILESTONE' }; // the site accent

/** Trim, collapse, and length-cap a value; appends an ellipsis when truncated. */
function clamp(value: string | null, max: number): string {
  if (!value) return '';
  const trimmed = value.replace(/\s+/g, ' ').trim();
  return trimmed.length > max ? `${trimmed.slice(0, max - 1)}…` : trimmed;
}

export function parseMilestoneOgParams(searchParams: URLSearchParams): MilestoneOgParams {
  const name = clamp(searchParams.get('name'), NAME_MAX);
  const label =
    clamp(searchParams.get('label') ?? searchParams.get('title'), LABEL_MAX) || 'Milestone';
  const value = clamp(searchParams.get('value'), VALUE_MAX) || null;

  const rawKind = searchParams.get('kind') ?? '';
  // Own keys only: a plain lookup would also find what every object inherits.
  const known = Object.hasOwn(KIND_STYLE, rawKind);
  const style = known ? KIND_STYLE[rawKind] : DEFAULT_STYLE;

  return {
    name,
    label,
    value,
    kind: known ? rawKind : 'default',
    accent: style.accent,
    tag: style.tag,
    lang: searchParams.get('lang') === 'ja' ? 'ja' : 'en',
  };
}

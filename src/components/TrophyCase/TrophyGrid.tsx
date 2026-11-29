'use client';

import { domAnimation, LazyMotion, MotionConfig, m, useReducedMotion } from 'framer-motion';
import { useCallback } from 'react';

import { Icon, type IconName } from '@/components/ui/Icon';

/**
 * The client island of the Trophy Case: framer-motion micro-interactions only
 * (UI_SPEC §3.1 / §4.1). The celebratory content is computed and serialized by the
 * server (`TrophyCase`) and handed in as `cards`; this wrapper adds the staggered
 * entrance, a subtle hover lift, and the per-card **Share** affordance (§3.7) that
 * opens the native share sheet (or a Twitter-intent fallback) for the milestone.
 *
 * Bundle & motion guardrails (UI_SPEC §4.1):
 *   - **Lean & route-scoped** — `LazyMotion` + the `domAnimation` feature bundle
 *     (with `strict`, forcing the small `m.*` components over `motion.*`) keeps the
 *     shipped motion runtime minimal, and the `'use client'` boundary code-splits
 *     it onto the Talent-Detail route only — it never enters Persona A's shared
 *     bundle.
 *   - **Reduced motion** — `MotionConfig reducedMotion="user"` makes framer-motion
 *     honour the OS setting automatically, and `useReducedMotion()` additionally
 *     skips the entrance/hover entirely so the cards simply render in place.
 *     Animation is never load-bearing for meaning — the content is identical
 *     either way.
 */
export interface TrophyCardData {
  /** Stable key (the milestone `kind`). */
  key: string;
  /** Decorative line-art glyph, e.g. `trophy` / `gamepad`. */
  icon: IconName;
  /** Human-readable celebration, e.g. "100th Minecraft stream" (display-as-is). */
  label: string;
  /** Formatted datum (e.g. "1.2M views"), or `null` when the kind carries none. */
  valueText: string | null;
  /** Provenance caption, e.g. "Achieved Mar 4, 2024", or `null`. */
  caption: string | null;
  /** Achieving-stream link (YouTube watch URL), or `null` → not a link. */
  href: string | null;
  /** Accessible name for the linked card. */
  linkLabel: string;
  /** Any CSS colour, for the card's icon badge + ring. */
  accent: string;
}

const cardClass =
  'flex h-full flex-col gap-2 rounded-2xl border border-white/10 bg-white/[0.04] p-5';
const linkClass =
  'rounded-2xl outline-none transition-colors hover:bg-white/[0.07] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus';

/** Replace `{token}` placeholders in a dictionary string. */
function fill(template: string, vars: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (_, key) => vars[key] ?? '');
}

/** Upload/share glyph (inline so the badge needs no icon dependency or emoji font). */
function ShareIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      width="16"
      height="16"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <title>share</title>
      <path d="M4 12v7a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7" />
      <path d="M12 15V3" />
      <path d="m8 7 4-4 4 4" />
    </svg>
  );
}

interface ShareButtonProps {
  card: TrophyCardData;
  talentName: string;
  reduce: boolean;
  label: string;
  ariaTemplate: string;
  textTemplate: string;
}

/**
 * Per-card Share button (UI_SPEC §3.7). Builds a celebratory message and a deep link
 * back to *this* milestone (`?m=<kind>`, so the talent page's OG tags resolve to the
 * matching milestone image), then opens the native share sheet via the Web Share API —
 * falling back to a Twitter web-intent in a new tab where it isn't available (most
 * desktops). All work is deferred to the click, so nothing runs at render.
 */
function ShareButton({
  card,
  talentName,
  reduce,
  label,
  ariaTemplate,
  textTemplate,
}: ShareButtonProps) {
  const onShare = useCallback(async () => {
    if (typeof window === 'undefined') return;

    const base = fill(textTemplate, { name: talentName, label: card.label });
    const text = card.valueText && card.valueText !== '—' ? `${base} (${card.valueText})` : base;

    const url = new URL(window.location.href);
    url.searchParams.set('m', card.key);
    const shareUrl = url.toString();

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: 'HoloSphere', text, url: shareUrl });
        return;
      } catch (error) {
        // The user dismissing the sheet is not an error — don't fall through to a tab.
        if (error instanceof DOMException && error.name === 'AbortError') return;
      }
    }

    const intent = `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}&url=${encodeURIComponent(shareUrl)}`;
    window.open(intent, '_blank', 'noopener,noreferrer');
  }, [card, talentName, textTemplate]);

  return (
    <m.button
      type="button"
      onClick={onShare}
      aria-label={fill(ariaTemplate, { label: card.label })}
      title={label}
      data-testid={`trophy-share-${card.key}`}
      className="absolute right-3 top-3 z-10 grid h-9 w-9 place-items-center rounded-full border border-white/15 bg-page/70 text-muted backdrop-blur transition-colors hover:bg-white/10 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
      whileHover={reduce ? undefined : { scale: 1.1 }}
      whileTap={reduce ? undefined : { scale: 0.9 }}
    >
      <ShareIcon />
    </m.button>
  );
}

function CardBody({ card }: { card: TrophyCardData }) {
  return (
    <>
      <span
        aria-hidden="true"
        className="grid h-11 w-11 place-items-center rounded-full ring-1"
        style={{
          backgroundColor: `color-mix(in srgb, ${card.accent} 12%, transparent)`,
          color: card.accent,
          borderColor: card.accent,
        }}
      >
        <Icon name={card.icon} size="lg" />
      </span>
      <p className="text-base font-semibold leading-snug text-white">{card.label}</p>
      {card.valueText && (
        <p className="text-2xl font-bold tabular-nums text-white">{card.valueText}</p>
      )}
      {card.caption && <p className="mt-auto text-xs text-muted">{card.caption}</p>}
    </>
  );
}

interface TrophyItemProps {
  card: TrophyCardData;
  index: number;
  reduce: boolean;
  /** Present → render the Share button (the page passes it; standalone usage omits it). */
  talentName?: string;
  shareLabel: string;
  shareAriaTemplate: string;
  shareTextTemplate: string;
}

function TrophyItem({
  card,
  index,
  reduce,
  talentName,
  shareLabel,
  shareAriaTemplate,
  shareTextTemplate,
}: TrophyItemProps) {
  return (
    <m.li
      className="relative"
      data-testid={`trophy-${card.key}`}
      initial={reduce ? false : { opacity: 0, y: 8 }}
      animate={reduce ? undefined : { opacity: 1, y: 0 }}
      transition={{ duration: 0.3, delay: reduce ? 0 : index * 0.06, ease: 'easeOut' }}
      whileHover={reduce ? undefined : { y: -2, scale: 1.015 }}
    >
      {card.href ? (
        <a
          href={card.href}
          target="_blank"
          rel="noreferrer"
          aria-label={card.linkLabel}
          className={`${cardClass} ${linkClass}`}
        >
          <CardBody card={card} />
        </a>
      ) : (
        <div className={cardClass}>
          <CardBody card={card} />
        </div>
      )}
      {/* Sibling (not nested) of the card link, so the two interactive elements
          never overlap in the a11y tree. */}
      {talentName ? (
        <ShareButton
          card={card}
          talentName={talentName}
          reduce={reduce}
          label={shareLabel}
          ariaTemplate={shareAriaTemplate}
          textTemplate={shareTextTemplate}
        />
      ) : null}
    </m.li>
  );
}

export interface TrophyGridProps {
  cards: TrophyCardData[];
  ariaLabel: string;
  /** Talent name — enables the per-card Share button when provided. */
  talentName?: string;
  shareLabel: string;
  shareAriaTemplate: string;
  shareTextTemplate: string;
}

export function TrophyGrid({
  cards,
  ariaLabel,
  talentName,
  shareLabel,
  shareAriaTemplate,
  shareTextTemplate,
}: TrophyGridProps) {
  const reduce = useReducedMotion() ?? false;

  return (
    <LazyMotion features={domAnimation} strict>
      <MotionConfig reducedMotion="user">
        <ul
          className="grid grid-cols-1 gap-4 sm:grid-cols-2"
          aria-label={ariaLabel}
          data-testid="trophy-grid"
        >
          {cards.map((card, index) => (
            <TrophyItem
              key={card.key}
              card={card}
              index={index}
              reduce={reduce}
              talentName={talentName}
              shareLabel={shareLabel}
              shareAriaTemplate={shareAriaTemplate}
              shareTextTemplate={shareTextTemplate}
            />
          ))}
        </ul>
      </MotionConfig>
    </LazyMotion>
  );
}

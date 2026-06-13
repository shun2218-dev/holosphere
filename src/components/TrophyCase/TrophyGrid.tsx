'use client';

import { domAnimation, LazyMotion, MotionConfig, m, useReducedMotion } from 'framer-motion';

/**
 * The client island of the Trophy Case: framer-motion micro-interactions only
 * (UI_SPEC §3.1 / §4.1). The celebratory content is computed and serialized by the
 * server (`TrophyCase`) and handed in as `cards`; this wrapper adds nothing but a
 * staggered entrance and a subtle hover lift.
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
  /** Decorative glyph, e.g. 🏆 / 🎮. */
  emoji: string;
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
  /** Accent colour for the card's emoji badge + ring. */
  accent: string;
}

const cardClass =
  'flex h-full flex-col gap-2 rounded-2xl border border-white/10 bg-white/[0.04] p-5';
const linkClass =
  'rounded-2xl outline-none transition-colors hover:bg-white/[0.07] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-fuchsia-400';

function CardBody({ card }: { card: TrophyCardData }) {
  return (
    <>
      <span
        aria-hidden="true"
        className="grid h-11 w-11 place-items-center rounded-full text-2xl ring-1"
        style={{
          backgroundColor: `${card.accent}1f`,
          color: card.accent,
          borderColor: card.accent,
        }}
      >
        {card.emoji}
      </span>
      <p className="text-base font-semibold leading-snug text-white">{card.label}</p>
      {card.valueText && (
        <p className="text-2xl font-bold tabular-nums text-white">{card.valueText}</p>
      )}
      {card.caption && <p className="mt-auto text-xs text-white/45">{card.caption}</p>}
    </>
  );
}

function TrophyItem({
  card,
  index,
  reduce,
}: {
  card: TrophyCardData;
  index: number;
  reduce: boolean;
}) {
  return (
    <m.li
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
    </m.li>
  );
}

export interface TrophyGridProps {
  cards: TrophyCardData[];
  ariaLabel: string;
}

export function TrophyGrid({ cards, ariaLabel }: TrophyGridProps) {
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
            <TrophyItem key={card.key} card={card} index={index} reduce={reduce} />
          ))}
        </ul>
      </MotionConfig>
    </LazyMotion>
  );
}

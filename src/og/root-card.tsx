import { ImageResponse } from 'next/og';

import {
  BRAND_NAVY,
  MARK_BAR_RADIUS,
  MARK_BAR_WIDTH,
  MARK_BARS,
  MARK_COLOR,
  MARK_VIEWBOX,
} from '@/brand/mark';
import type { Locale } from '@/i18n/config';

import { CARD_FONT_FAMILY, loadCardFonts } from './card-fonts';
import { ROOT_CARD_COPY } from './root-card-copy';

export { ROOT_CARD_COPY } from './root-card-copy';

/**
 * The site's default share card (1200×630), drawn by `next/og` (Satori → PNG) for
 * every page that has no card of its own (#439). Served at `/{lang}/opengraph-image`
 * and `/{lang}/twitter-image` (`./root-card-route.ts`), so the two stay the same;
 * each locale gets its own words.
 *
 * Layout from the approved board (LG-2): the lockup top left, a two-line headline,
 * what the site has, the unofficial-fan-site line at the bottom, and the mark at
 * 620px bleeding off the right edge. Set in the site's face, IBM Plex Sans JP (bundled
 * renamed as "HoloSphere Card Sans"),
 * Light for the headline and "Holo", Medium for "Sphere".
 *
 * The font is bundled (`./card-fonts.ts`), subset to the card's words, so drawing
 * the card fetches nothing. No `runtime` segment config (banned under Cache
 * Components; `next/og` runs fine on Node). Satori supports only flexbox and a CSS subset, so every
 * container with several children sets `display: 'flex'`.
 */

export const ROOT_OG_SIZE = { width: 1200, height: 630 } as const;

const INK = '#e8eefc';
const SUB = '#c3cfe8';
const FOOT = '#9fb0d0';

const HOST = 'holosphere';

/** The mark as an SVG Satori can draw, `size` px square. */
function Mark({ size }: { size: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${MARK_VIEWBOX} ${MARK_VIEWBOX}`}
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      {MARK_BARS.map((bar) => (
        <rect
          key={bar.x}
          x={bar.x}
          y={bar.y}
          width={MARK_BAR_WIDTH}
          height={bar.height}
          rx={MARK_BAR_RADIUS}
          fill={MARK_COLOR}
        />
      ))}
    </svg>
  );
}

/** The lockup at 48px: on the 319 × 64 lockup grid the text starts at x = 82. */
function Lockup() {
  return (
    <div style={{ display: 'flex', alignItems: 'center' }}>
      <Mark size={48} />
      <div
        style={{
          display: 'flex',
          marginLeft: 13.5,
          fontSize: 31.5,
          lineHeight: 1,
          color: INK,
        }}
      >
        <span style={{ fontWeight: 300 }}>Holo</span>
        <span style={{ fontWeight: 500 }}>Sphere</span>
      </div>
    </div>
  );
}

function RootCard({ locale }: { locale: Locale }) {
  const copy = ROOT_CARD_COPY[locale];
  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        position: 'relative',
        overflow: 'hidden',
        backgroundColor: BRAND_NAVY,
        color: INK,
        fontFamily: `"${CARD_FONT_FAMILY}"`,
      }}
    >
      <div style={{ position: 'absolute', right: -90, top: 30, display: 'flex' }}>
        <Mark size={620} />
      </div>

      <div style={{ position: 'absolute', left: 72, top: 64, display: 'flex' }}>
        <Lockup />
      </div>

      <div
        style={{
          position: 'absolute',
          left: 72,
          top: 200,
          width: 760,
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            fontSize: 56,
            fontWeight: 300,
            lineHeight: 1.3,
            letterSpacing: -1.12,
          }}
        >
          <span>{copy.headline[0]}</span>
          <span>{copy.headline[1]}</span>
        </div>
        <div style={{ display: 'flex', marginTop: 24, fontSize: 22, fontWeight: 400, color: SUB }}>
          {copy.sub}
        </div>
      </div>

      <div
        style={{
          position: 'absolute',
          left: 72,
          bottom: 48,
          display: 'flex',
          fontSize: 16,
          fontWeight: 400,
          color: FOOT,
        }}
      >
        <span>{copy.foot}</span>
        <span style={{ marginLeft: 16 }}>{HOST}</span>
      </div>
    </div>
  );
}

/** Every character the card draws in `locale`. */
export function rootCardText(locale: Locale): string {
  const copy = ROOT_CARD_COPY[locale];
  return ['HoloSphere', ...copy.headline, copy.sub, copy.foot, HOST].join(' ');
}

/** Every character the card draws in any locale: what the bundled font must hold. */
export function allRootCardText(): string {
  return (Object.keys(ROOT_CARD_COPY) as Locale[]).map(rootCardText).join(' ');
}

/**
 * How long the card may be cached. The URLs carry no version, so a CDN keeps it a
 * day and may serve it a week while it fetches a new one; browsers always ask
 * again. A changed card therefore shows within a day, not never.
 */
export const ROOT_CARD_CACHE_CONTROL =
  'public, max-age=0, s-maxage=86400, stale-while-revalidate=604800';

/** Render the default share card for `locale`; used by the OG and Twitter image routes. */
export async function renderRootOgImage(locale: Locale): Promise<ImageResponse> {
  return new ImageResponse(<RootCard locale={locale} />, {
    ...ROOT_OG_SIZE,
    fonts: await loadCardFonts(),
    headers: { 'cache-control': ROOT_CARD_CACHE_CONTROL },
  });
}

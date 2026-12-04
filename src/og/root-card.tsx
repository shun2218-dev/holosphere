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

import { loadGoogleFont } from './fonts';

/**
 * The site's default share card (1200×630), drawn by `next/og` (Satori → PNG) for
 * every page that has no card of its own (#439). Shared by
 * `src/app/[lang]/opengraph-image.tsx` and `twitter-image.tsx`, so the two stay the
 * same; each locale gets its own words.
 *
 * Layout from the approved board (LG-2): the lockup top left, a two-line headline,
 * what the site has, the unofficial-fan-site line at the bottom, and the mark at
 * 620px bleeding off the right edge. Set in IBM Plex Sans JP, the site's face,
 * Light for the headline and "Holo", Medium for "Sphere".
 *
 * No `runtime` segment config (banned under Cache Components; `next/og` runs fine
 * on Node). If the font can't be fetched, Satori falls back to its built-in Latin
 * face rather than failing. Satori supports only flexbox and a CSS subset, so every
 * container with several children sets `display: 'flex'`.
 */

export const ROOT_OG_SIZE = { width: 1200, height: 630 } as const;
export const ROOT_OG_ALT =
  'HoloSphere — an unofficial fan site for Hololive talents’ songs and stats';
export const ROOT_OG_CONTENT_TYPE = 'image/png';

const CARD_FONT = 'IBM Plex Sans JP';
const INK = '#e8eefc';
const SUB = '#c3cfe8';
const FOOT = '#9fb0d0';

/** The card's words. Not in the dictionaries: they are part of the picture. */
export const ROOT_CARD_COPY: Record<
  Locale,
  { headline: [string, string]; sub: string; foot: string }
> = {
  ja: {
    headline: ['タレントの歌と数字を、', 'ひとつの場所で。'],
    sub: '楽曲・再生数の伸び・コラボ・記念日',
    foot: 'ファンが作る非公式のサイト',
  },
  en: {
    headline: ['Talents’ songs and stats,', 'all in one place.'],
    sub: 'Songs · View growth · Collabs · Anniversaries',
    foot: 'An unofficial site made by fans',
  },
};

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
        fontFamily: `"${CARD_FONT}"`,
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

/** Every character the card draws in `locale`, for subsetting the font. */
export function rootCardText(locale: Locale): string {
  const copy = ROOT_CARD_COPY[locale];
  return ['HoloSphere', ...copy.headline, copy.sub, copy.foot, HOST].join(' ');
}

/** Render the default share card for `locale`; used by the OG and Twitter image routes. */
export async function renderRootOgImage(locale: Locale): Promise<ImageResponse> {
  const text = rootCardText(locale);
  const loaded = await Promise.all(
    ([300, 400, 500] as const).map((weight) => loadGoogleFont(weight, text, CARD_FONT)),
  );
  const fonts = loaded.filter((font) => font !== null);

  return new ImageResponse(<RootCard locale={locale} />, {
    ...ROOT_OG_SIZE,
    fonts: fonts.length > 0 ? fonts : undefined,
  });
}

import { ImageResponse } from 'next/og';

import { loadOgFonts, OG_FONT_FAMILY } from './fonts';

/**
 * The root site share card (1200×630) rendered by `next/og` (Satori → PNG) — the
 * default Open Graph / Twitter image for every route that doesn't supply its own
 * (the talent pages override it with their per-milestone card). Shared by
 * `src/app/opengraph-image.tsx` and `src/app/twitter-image.tsx` so the two stay
 * identical.
 *
 * Robustness mirrors the milestone card: no `runtime` segment config (banned
 * under Cache Components — `next/og` runs fine on Node) and the font load
 * degrades to the built-in face on failure. Satori supports only flexbox + a CSS
 * subset (no `grid`), so every multi-child container sets `display: 'flex'`.
 */

export const ROOT_OG_SIZE = { width: 1200, height: 630 } as const;
export const ROOT_OG_ALT = 'HoloSphere — Hololive fandom data, visualized';
export const ROOT_OG_CONTENT_TYPE = 'image/png';

const HEADLINE = 'Hololive fandom data, visualized';
const TAGLINE = 'Collaboration network · Stream activity · Talent analytics';
const HOST = 'holosphere';
const ACCENT = '#e879f9';

/** The orbit mark — the logo's sphere + tilted ring, composed from CSS boxes. */
function OrbitMark() {
  return (
    <div
      style={{
        display: 'flex',
        position: 'relative',
        width: 56,
        height: 56,
        marginRight: 22,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {/* Tilted orbit ring (drawn first → sits behind the sphere). */}
      <div
        style={{
          position: 'absolute',
          width: 56,
          height: 22,
          borderRadius: '50%',
          border: `3px solid ${ACCENT}`,
          transform: 'rotate(-20deg)',
          display: 'flex',
        }}
      />
      {/* The sphere. */}
      <div
        style={{
          width: 34,
          height: 34,
          borderRadius: '50%',
          backgroundImage: 'linear-gradient(135deg, #f5d0fe, #c026d3)',
          display: 'flex',
        }}
      />
    </div>
  );
}

function RootCard() {
  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        padding: '70px 80px',
        color: '#ffffff',
        fontFamily: `"${OG_FONT_FAMILY}"`,
        backgroundColor: '#0b0b14',
        backgroundImage: 'linear-gradient(135deg, #0b0b14 0%, #15122a 58%, #1e1038 100%)',
        position: 'relative',
      }}
    >
      {/* Top accent bar — the brand fuchsia flourish. */}
      <div
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          height: 10,
          backgroundColor: ACCENT,
          display: 'flex',
        }}
      />

      {/* Decorative concentric orbit rings, bleeding off the bottom-right corner. */}
      <div
        style={{
          position: 'absolute',
          right: -170,
          bottom: -210,
          width: 640,
          height: 640,
          borderRadius: '50%',
          border: '2px solid rgba(232,121,249,0.22)',
          display: 'flex',
        }}
      />
      <div
        style={{
          position: 'absolute',
          right: -70,
          bottom: -120,
          width: 430,
          height: 430,
          borderRadius: '50%',
          border: '2px solid rgba(232,121,249,0.14)',
          display: 'flex',
        }}
      />

      {/* Header: mark + two-tone wordmark. */}
      <div style={{ display: 'flex', alignItems: 'center' }}>
        <OrbitMark />
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            fontSize: 48,
            fontWeight: 700,
            letterSpacing: -1,
          }}
        >
          <span style={{ color: '#ffffff' }}>Holo</span>
          <span style={{ color: ACCENT }}>Sphere</span>
        </div>
      </div>

      {/* Body: the headline. */}
      <div style={{ display: 'flex', flexDirection: 'column', maxWidth: 900 }}>
        <div style={{ display: 'flex', fontSize: 74, fontWeight: 700, lineHeight: 1.08 }}>
          {HEADLINE}
        </div>
      </div>

      {/* Footer: tagline + host. */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          fontSize: 26,
          color: 'rgba(255,255,255,0.5)',
        }}
      >
        <div style={{ display: 'flex' }}>{TAGLINE}</div>
        <div style={{ display: 'flex' }}>{HOST}</div>
      </div>
    </div>
  );
}

/** Render the root share card; reused by both the OG and Twitter image routes. */
export async function renderRootOgImage(): Promise<ImageResponse> {
  // Subset the font to exactly the glyphs this card draws → a tiny payload.
  const text = `HoloSphere ${HEADLINE} ${TAGLINE} ${HOST}`;
  const fonts = await loadOgFonts(text);

  return new ImageResponse(<RootCard />, { ...ROOT_OG_SIZE, fonts });
}

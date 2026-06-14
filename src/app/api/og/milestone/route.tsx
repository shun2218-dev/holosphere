import { ImageResponse } from 'next/og';

import { MILESTONE_OG_SIZE, type MilestoneOgParams, parseMilestoneOgParams } from './params';

/**
 * Dynamic milestone OG image: `GET /api/og/milestone` (UI_SPEC §3.7 "polish & share").
 *
 * Renders a branded 1200×630 stat card with the official `next/og` `ImageResponse`
 * (Satori → PNG) — **no third-party screenshot service**. The talent-detail page points
 * its `openGraph` / `twitter:summary_large_image` tags here (per-milestone via `?m=…`),
 * so sharing a talent page on X unfurls this card.
 *
 * Robustness:
 *   - **Node default runtime.** No `export const runtime` — that segment config is
 *     rejected under Cache Components (see the ingest route); `next/og` runs fine on Node.
 *   - **Never 500 on a font.** Japanese talent names need a CJK face, but Satori's
 *     built-in font is Latin-only. We fetch a *subsetted* Noto Sans JP (only the glyphs
 *     this card uses) from Google Fonts; any failure degrades to the built-in font
 *     rather than erroring. The whole handler is wrapped so a render fault returns a
 *     plain 500, never an unhandled throw.
 *   - **Validated input** — every field is clamped/whitelisted in {@link parseMilestoneOgParams}.
 *
 * Satori supports only flexbox + a subset of CSS (no `grid`); every container that holds
 * more than one child sets `display: 'flex'` explicitly.
 */

const FONT_FAMILY = 'Noto Sans JP';
// Every static string the card renders — so the font subset always covers the chrome
// (wordmark, tagline, host, both pill tags), independent of the dynamic text. Keep in
// sync with the literals in `MilestoneCard` and the tags in `params.ts`.
const STATIC_GLYPHS = 'HoloSphere holosphere Hololive activity & analytics MILESTONE TOP STREAM';

interface LoadedFont {
  name: string;
  data: ArrayBuffer;
  weight: 400 | 700;
  style: 'normal';
}

/**
 * Fetch a single weight of Noto Sans JP, subsetted to `text`. Google's CSS API returns
 * a `truetype` URL when the request carries no modern browser User-Agent (Node `fetch`
 * sends none), which is exactly the format Satori wants. Returns `null` on any failure.
 */
async function loadGoogleFont(weight: 400 | 700, text: string): Promise<LoadedFont | null> {
  try {
    const cssUrl = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(
      FONT_FAMILY,
    )}:wght@${weight}&text=${encodeURIComponent(text)}`;
    const cssRes = await fetch(cssUrl);
    if (!cssRes.ok) return null;
    const css = await cssRes.text();
    const match = css.match(/src:\s*url\(([^)]+)\)\s*format\(['"]?(?:truetype|opentype)['"]?\)/);
    const fontUrl = match?.[1];
    if (!fontUrl) return null;
    const fontRes = await fetch(fontUrl);
    if (!fontRes.ok) return null;
    return { name: FONT_FAMILY, data: await fontRes.arrayBuffer(), weight, style: 'normal' };
  } catch {
    return null;
  }
}

function MilestoneCard({ params }: { params: MilestoneOgParams }) {
  const { name, label, value, accent, tag } = params;
  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        padding: '64px 72px',
        color: '#ffffff',
        fontFamily: `"${FONT_FAMILY}"`,
        backgroundColor: '#0b0b14',
        backgroundImage: 'linear-gradient(135deg, #0b0b14 0%, #15122a 58%, #1e1038 100%)',
        position: 'relative',
      }}
    >
      {/* Top accent bar — the kind's colour as a brand flourish. */}
      <div
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          height: 10,
          backgroundColor: accent,
          display: 'flex',
        }}
      />

      {/* Header: wordmark + kind pill. */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            fontSize: 38,
            fontWeight: 700,
            letterSpacing: -1,
          }}
        >
          <span style={{ color: '#ffffff' }}>Holo</span>
          <span style={{ color: '#e879f9' }}>Sphere</span>
        </div>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            padding: '10px 24px',
            borderRadius: 999,
            border: `2px solid ${accent}`,
            color: accent,
            fontSize: 24,
            fontWeight: 700,
            letterSpacing: 4,
          }}
        >
          {tag}
        </div>
      </div>

      {/* Body: talent name, the milestone headline, then the datum. */}
      <div style={{ display: 'flex', flexDirection: 'column' }}>
        {name ? (
          <div
            style={{
              display: 'flex',
              fontSize: 36,
              fontWeight: 400,
              color: 'rgba(255,255,255,0.72)',
              marginBottom: 18,
            }}
          >
            {name}
          </div>
        ) : null}
        <div
          style={{ display: 'flex', fontSize: 66, fontWeight: 700, lineHeight: 1.1, maxWidth: 980 }}
        >
          {label}
        </div>
        {value ? (
          <div
            style={{
              display: 'flex',
              fontSize: 100,
              fontWeight: 700,
              color: accent,
              marginTop: 26,
            }}
          >
            {value}
          </div>
        ) : null}
      </div>

      {/* Footer: tagline + host. */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          fontSize: 24,
          color: 'rgba(255,255,255,0.45)',
        }}
      >
        <div style={{ display: 'flex' }}>Hololive activity & analytics</div>
        <div style={{ display: 'flex' }}>holosphere</div>
      </div>
    </div>
  );
}

/**
 * Next signals control flow (e.g. bailing a route out of prerendering to dynamic when
 * it reads the request) by throwing tagged errors carrying a `digest`. Those must
 * propagate untouched — swallowing them breaks the framework's render machinery — so
 * the catch below re-throws them and only handles genuine render faults.
 */
function isNextControlFlowError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'digest' in error &&
    typeof (error as { digest: unknown }).digest === 'string' &&
    ((error as { digest: string }).digest.startsWith('NEXT_') ||
      (error as { digest: string }).digest === 'DYNAMIC_SERVER_USAGE')
  );
}

export async function GET(request: Request): Promise<Response> {
  // Read request data *outside* the try: accessing `request.url` is what bails this
  // route out to dynamic, and that control-flow throw must reach Next, not the catch.
  const { searchParams } = new URL(request.url);
  const params = parseMilestoneOgParams(searchParams);

  try {
    // Subset only the glyphs this specific card needs → a tiny font payload.
    const text = `${STATIC_GLYPHS}${params.name}${params.label}${params.value ?? ''}${params.tag}`;
    const loaded = await Promise.all([loadGoogleFont(400, text), loadGoogleFont(700, text)]);
    const fonts = loaded.filter((font): font is LoadedFont => font !== null);

    return new ImageResponse(<MilestoneCard params={params} />, {
      ...MILESTONE_OG_SIZE,
      fonts: fonts.length > 0 ? fonts : undefined,
    });
  } catch (error) {
    if (isNextControlFlowError(error)) throw error;
    console.error('[og/milestone] failed to render image', error);
    return new Response('Failed to generate image', { status: 500 });
  }
}

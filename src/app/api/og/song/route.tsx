import { ImageResponse } from 'next/og';

import { loadOgFonts, OG_FONT_FAMILY } from '@/og/fonts';

import { parseSongOgParams, SONG_OG_SIZE, type SongOgParams, songOgSubtitle } from './params';

/**
 * Dynamic song-hub OG image: `GET /api/og/song` (epic #153, issue #178).
 *
 * Renders a branded 1200×630 card for a song hub — the song title plus its
 * "N videos · M talents" reach — with the official `next/og` `ImageResponse`
 * (Satori → PNG). The song-hub page points its `openGraph` / `twitter` tags here
 * (`?title=…&videos=…&talents=…&lang=…`), so sharing a hub unfurls this card.
 * URLs shared earlier have `covers=` instead and still show their cover count.
 *
 * Robustness (mirrors `/api/og/milestone`):
 *   - **Node default runtime.** No `export const runtime` — that segment config is
 *     rejected under Cache Components; `next/og` runs fine on Node.
 *   - **Never 500 on a font.** Japanese song titles need a CJK face, but Satori's
 *     built-in font is Latin-only. We fetch a *subsetted* Noto Sans JP (only the
 *     glyphs this card uses); any failure degrades to the built-in font.
 *   - **Validated input** — every field is clamped/whitelisted in {@link parseSongOgParams}.
 *
 * Satori supports only flexbox + a subset of CSS; every multi-child container sets
 * `display: 'flex'` explicitly.
 */

const FONT_FAMILY = OG_FONT_FAMILY;
const ACCENT = '#8fe3ff'; // the site accent
// Every static string the card renders — so the font subset always covers the chrome,
// independent of the dynamic title/subtitle. Keep in sync with the literals below.
const STATIC_GLYPHS = 'HoloSphere holosphere Hololive activity & analytics SONG';

function VideoCard({ params }: { params: SongOgParams }) {
  const subtitle = songOgSubtitle(params);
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
        backgroundColor: '#0b1226',
        backgroundImage: 'linear-gradient(135deg, #0b1226 0%, #102042 100%)',
        position: 'relative',
      }}
    >
      {/* Top accent bar. */}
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
          <span style={{ color: ACCENT }}>Sphere</span>
        </div>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            padding: '10px 24px',
            borderRadius: 999,
            border: `2px solid ${ACCENT}`,
            color: ACCENT,
            fontSize: 24,
            fontWeight: 700,
            letterSpacing: 4,
          }}
        >
          SONG
        </div>
      </div>

      {/* Body: song title, then its reach. */}
      <div style={{ display: 'flex', flexDirection: 'column' }}>
        <div
          style={{
            display: 'flex',
            fontSize: 76,
            fontWeight: 700,
            lineHeight: 1.1,
            maxWidth: 1010,
          }}
        >
          {params.title}
        </div>
        {subtitle ? (
          <div
            style={{
              display: 'flex',
              fontSize: 40,
              fontWeight: 400,
              color: 'rgba(255,255,255,0.72)',
              marginTop: 26,
            }}
          >
            {subtitle}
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
 * Next signals control flow (e.g. bailing a route to dynamic when it reads the
 * request) by throwing tagged errors carrying a `digest`. Those must propagate
 * untouched, so the catch below re-throws them and only handles render faults.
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
  const params = parseSongOgParams(searchParams);

  try {
    const text = `${STATIC_GLYPHS}${params.title}${songOgSubtitle(params)}`;
    const fonts = await loadOgFonts(text);

    return new ImageResponse(<VideoCard params={params} />, {
      ...SONG_OG_SIZE,
      fonts,
    });
  } catch (error) {
    if (isNextControlFlowError(error)) throw error;
    console.error('[og/song] failed to render image', error);
    return new Response('Failed to generate image', { status: 500 });
  }
}

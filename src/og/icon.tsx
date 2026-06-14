/**
 * Shared brand-icon element for the generated `icon` / `apple-icon` routes —
 * the orbit mark (tilted ring + sphere) on the dark brand gradient, composed
 * from CSS boxes so it renders through `next/og` (Satori) at any size. No text,
 * so no font load is needed. Geometry scales with `size` to stay crisp from a
 * 32px favicon up to a 180px Apple touch icon.
 */

const ACCENT = '#e879f9';

export function brandIconElement(size: number, radius = 0) {
  const sphere = Math.round(size * 0.42);
  const ringW = Math.round(size * 0.82);
  const ringH = Math.round(size * 0.34);
  const ringBorder = Math.max(2, Math.round(size * 0.06));

  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        position: 'relative',
        borderRadius: radius,
        backgroundColor: '#0b0b14',
        backgroundImage: 'linear-gradient(135deg, #15122a 0%, #2a1247 100%)',
      }}
    >
      {/* Tilted orbit ring behind the sphere. */}
      <div
        style={{
          position: 'absolute',
          width: ringW,
          height: ringH,
          borderRadius: '50%',
          border: `${ringBorder}px solid ${ACCENT}`,
          transform: 'rotate(-20deg)',
          display: 'flex',
        }}
      />
      {/* The sphere. */}
      <div
        style={{
          width: sphere,
          height: sphere,
          borderRadius: '50%',
          backgroundImage: 'linear-gradient(135deg, #f5d0fe, #c026d3)',
          display: 'flex',
        }}
      />
    </div>
  );
}

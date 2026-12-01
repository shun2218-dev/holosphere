/**
 * The colours, lightest first. `GradientBackdrop.test.tsx` checks that text is
 * readable on them.
 */
export const GRADIENT_COLORS = ['#24407f', '#1c3272', '#172a5c'] as const;

const [FIRST, SECOND, BASE] = GRADIENT_COLORS;

/**
 * A blue glow behind a page without artwork, running up behind the nav. Like
 * `Backdrop`, it is placed against `<body>`, so don't render it inside a positioned
 * ancestor.
 */
export function GradientBackdrop() {
  return (
    <div
      aria-hidden="true"
      data-testid="gradient-backdrop"
      className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[1400px] max-h-full [mask-image:linear-gradient(black_55%,transparent)]"
      style={{
        background: `radial-gradient(90% 60% at 20% 12%, ${FIRST}, transparent), radial-gradient(80% 70% at 95% 45%, ${SECOND}, transparent), ${BASE}`,
      }}
    />
  );
}

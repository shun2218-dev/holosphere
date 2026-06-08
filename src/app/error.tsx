'use client';

/**
 * Route-level error boundary for the dashboard.
 *
 * With Cache Components, a serverless cache-miss re-runs the DB reads at request
 * time; a transient Postgres outage would otherwise surface as an unstyled
 * crash. This degrades gracefully and offers a retry (`reset` re-renders the
 * segment, re-attempting the data fetch).
 */
export default function ErrorBoundary({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="mx-auto flex min-h-[60vh] w-full max-w-6xl flex-1 flex-col items-center justify-center gap-4 bg-[#0b0b14] px-6 py-12 text-center text-white">
      <h1 className="text-2xl font-bold tracking-tight">
        Holo<span className="text-fuchsia-400">Sphere</span> is having a moment
      </h1>
      <p className="max-w-md text-white/60">
        We couldn’t load the fandom data right now. This is usually temporary.
      </p>
      <button
        type="button"
        onClick={reset}
        className="rounded-full border border-white/20 bg-white/[0.06] px-5 py-2 text-sm font-medium transition hover:bg-white/[0.12]"
      >
        Try again
      </button>
    </main>
  );
}

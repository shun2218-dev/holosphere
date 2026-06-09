const SKELETONS = ['a', 'b', 'c', 'd'];

/**
 * Streaming fallback for the analytics route. With Cache Components this is
 * prefetched, so navigation to /analytics feels instant while the cached read
 * resolves.
 */
export default function Loading() {
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-12 bg-[#0b0b14] px-6 py-12 text-white">
      <div className="space-y-3">
        <div className="h-10 w-48 animate-pulse rounded bg-white/10 motion-reduce:animate-none" />
        <div className="h-4 w-full max-w-2xl animate-pulse rounded bg-white/5 motion-reduce:animate-none" />
      </div>
      <div className="grid gap-8 lg:grid-cols-2">
        {SKELETONS.map((id) => (
          <div
            key={id}
            className="h-64 animate-pulse rounded-2xl border border-white/10 bg-white/[0.03] motion-reduce:animate-none"
          />
        ))}
      </div>
    </main>
  );
}

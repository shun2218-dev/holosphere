import { PageContainer } from '@/components/ui/PageContainer';

const SKELETONS = ['a', 'b', 'c', 'd'];

/**
 * Streaming fallback for the analytics route. With Cache Components this is
 * prefetched, so navigation to /analytics feels instant while the cached read
 * resolves. Shares `PageContainer` so the skeleton frame matches the real page
 * (same SP padding + rhythm — no layout shift on resolve).
 */
export default function Loading() {
  return (
    <PageContainer aria-busy="true">
      <div className="space-y-3">
        <div className="h-10 w-48 animate-pulse rounded bg-white/10 motion-reduce:animate-none" />
        <div className="h-4 w-full max-w-2xl animate-pulse rounded bg-white/5 motion-reduce:animate-none" />
      </div>
      {/* Prominent Now Rising hero (full-width) — matches the real top section. */}
      <div className="h-72 animate-pulse rounded-2xl border border-white/10 bg-white/[0.03] motion-reduce:animate-none" />
      <div className="grid gap-8 lg:grid-cols-2">
        {SKELETONS.map((id) => (
          <div
            key={id}
            className="h-64 animate-pulse rounded-2xl border border-white/10 bg-white/[0.03] motion-reduce:animate-none"
          />
        ))}
      </div>
    </PageContainer>
  );
}

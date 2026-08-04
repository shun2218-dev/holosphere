import { PageContainer } from '@/components/ui/PageContainer';

/** Route-level skeleton mirroring the talent-music page frame (#157). */
export default function TalentMusicLoading() {
  return (
    <PageContainer gap="md">
      <div className="flex flex-col gap-3" aria-busy="true">
        <div className="h-4 w-24 animate-pulse rounded-full bg-white/5 motion-reduce:animate-none" />
        <div className="h-9 w-64 animate-pulse rounded-full bg-white/10 motion-reduce:animate-none" />
        <div className="h-4 w-80 max-w-full animate-pulse rounded-full bg-white/5 motion-reduce:animate-none" />
        <div className="h-56 animate-pulse rounded-2xl border border-white/10 bg-white/[0.03] motion-reduce:animate-none" />
        <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-4">
          {['a', 'b', 'c', 'd'].map((id) => (
            <div
              key={id}
              className="aspect-[3/4] animate-pulse rounded-2xl border border-white/10 bg-white/[0.03] motion-reduce:animate-none"
            />
          ))}
        </div>
      </div>
    </PageContainer>
  );
}

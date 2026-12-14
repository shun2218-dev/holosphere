import { loadingPlaceholder } from '@/components/ui/loading-placeholder';
import { PageContainer } from '@/components/ui/PageContainer';

const PULSE = 'animate-pulse motion-reduce:animate-none';

/**
 * A talent's music page while it streams in (#310): the same frame as the page,
 * so nothing jumps when it arrives. The pictures sit where
 * `TalentMusicHeader`'s do (on top on a phone, beside the title from `lg`,
 * reaching the nav and the edge), then the title, the count, and 歌のあゆみ's
 * four steps. No text: it only holds the places.
 */
export function TalentMusicSkeleton() {
  return (
    <PageContainer
      gap="md"
      aria-busy="true"
      data-testid="talent-music-skeleton"
      {...loadingPlaceholder}
    >
      <div className="-mx-5 -mt-8 sm:-mt-12 md:-mx-10 flex flex-col lg:flex-row lg:justify-between">
        <div className="flex min-w-0 flex-1 flex-col gap-6 px-5 pt-6 md:px-10 lg:pt-10 lg:pb-8">
          <div className={`h-5 w-32 rounded-full bg-white/5 ${PULSE}`} />
          <div>
            <div
              className={`h-[46px] w-72 max-w-full rounded-full bg-white/10 md:h-16 md:w-96 ${PULSE}`}
            />
            <div className={`mt-5 h-11 w-28 rounded-full bg-white/5 md:h-[52px] ${PULSE}`} />
            <div className={`mt-4 h-4 w-80 max-w-full rounded-full bg-white/5 ${PULSE}`} />
          </div>
        </div>
        <div className="order-first grid w-full shrink-0 grid-cols-2 lg:order-none lg:w-[44%] xl:w-[560px]">
          {['a', 'b', 'c', 'd'].map((id) => (
            <div key={id} className={`aspect-video bg-white/[0.04] ${PULSE}`} />
          ))}
        </div>
      </div>
      <div className="mt-6 flex flex-col gap-5 lg:mt-10">
        <div className={`h-8 w-40 rounded-full bg-white/10 ${PULSE}`} />
        <div className="flex flex-col gap-5 lg:grid lg:grid-cols-4">
          {['a', 'b', 'c', 'd'].map((id) => (
            <div key={id} className="flex gap-3.5 pl-7 lg:flex-col lg:gap-2.5 lg:pl-0">
              <div
                className={`aspect-video w-[104px] shrink-0 rounded-lg bg-white/[0.04] lg:w-full ${PULSE}`}
              />
              <div className="flex min-w-0 flex-1 flex-col gap-2">
                <div className={`h-3.5 w-24 rounded-full bg-white/5 ${PULSE}`} />
                <div className={`h-4 w-full max-w-56 rounded-full bg-white/5 ${PULSE}`} />
              </div>
            </div>
          ))}
        </div>
      </div>
    </PageContainer>
  );
}

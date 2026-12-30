import type { ReactNode } from 'react';

export interface PageHeaderProps {
  /** The page's only `<h1>`: a name, or one of the four main sections' `SectionTitle`. */
  title: ReactNode;
  /** The `ViewSwitch`, at the right end of the row. */
  views?: ReactNode;
  /** The `Breadcrumb` of a page inside a list. It goes in the space above the title. */
  back?: ReactNode;
  /** A line or two under the row, for what the page doesn't say elsewhere. */
  intro?: ReactNode;
}

/**
 * The top of every list page (#641): the title and the view switch in one row. The switch
 * goes to a second row when it doesn't fit. The space above the title is always the same,
 * with or without a way back in it, so the titles start at one height.
 *
 * Put it straight in `<main>`: with a switch, the row stays bright while the view under it
 * loads (`data-nav-keep`, #490). The title waits for nothing, so it can be prerendered. The
 * switch can stream in beside it, and the row keeps its height.
 */
export function PageHeader({ title, views, back, intro }: PageHeaderProps) {
  return (
    <div data-nav-keep={views ? '' : undefined} data-testid="page-header">
      <div className="flex h-5 items-center md:h-9">{back}</div>
      <div className="flex min-h-[46px] flex-wrap items-center justify-between gap-x-1.5 gap-y-3 md:min-h-[68px] md:gap-x-3">
        <h1 className="min-w-0 font-light text-[34px] leading-[46px] tracking-[-0.03em] [overflow-wrap:anywhere] md:text-[56px] md:leading-[68px]">
          {title}
        </h1>
        {views}
      </div>
      {intro != null ? <p className="mt-2 max-w-2xl text-muted md:mt-3">{intro}</p> : null}
    </div>
  );
}

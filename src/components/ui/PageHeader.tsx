import type { ReactNode } from 'react';

export interface PageHeaderProps {
  /** The page's only `<h1>`: a name, or one of the four main sections' `SectionTitle`. */
  title: ReactNode;
  /** The `ViewSwitch`, at the right end of the row. */
  views?: ReactNode;
  /** The `Breadcrumb` of a page inside a list, 8px above the title. */
  trail?: ReactNode;
  /** A line or two under the row, for what the page doesn't say elsewhere. */
  intro?: ReactNode;
}

/**
 * The top of every list page (#641): the title and the view switch in one row. The switch
 * goes to a second row when it doesn't fit. The lists' titles all start at one height, and a
 * page inside a list has its `Breadcrumb` in that space and its title 8px lower (#701).
 *
 * Put it straight in `<main>`: with a switch, the row stays bright while the view under it
 * loads (`data-nav-keep`, #490). The title waits for nothing, so it can be prerendered. The
 * switch can stream in beside it, and the row keeps its height.
 */
export function PageHeader({ title, views, trail, intro }: PageHeaderProps) {
  return (
    <div data-nav-keep={views ? '' : undefined} data-testid="page-header">
      {trail ? <div className="mb-2">{trail}</div> : <div className="h-5 md:h-9" />}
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

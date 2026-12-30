import type { ReactNode } from 'react';

import { loadingPlaceholder } from './loading-placeholder';

export interface PageHeaderProps {
  /** The page's only `<h1>`. */
  title: string;
  /** How many there are of what the title names: a {@link PageCount}, beside the title. */
  count?: ReactNode;
  /** The `ViewSwitch`, at the right end of the row. */
  views?: ReactNode;
  /** The `Breadcrumb` of a page inside a list. It goes in the space above the title. */
  back?: ReactNode;
  /** A line or two under the row, for what the page doesn't say elsewhere. */
  intro?: ReactNode;
}

/**
 * The top of every list page (#641): the title, a small count and the view switch in one
 * row. The switch goes to a second row when it doesn't fit. The space above the title is
 * always the same, with or without a way back in it, so the titles start at one height.
 *
 * Put it straight in `<main>`: with a switch, the row stays bright while the view under it
 * loads (`data-nav-keep`, #490). The title is plain text, so it can be prerendered. The
 * count and the switch can stream in beside it, and the row keeps its height.
 */
export function PageHeader({ title, count, views, back, intro }: PageHeaderProps) {
  return (
    // The gaps let "Music 2,380" and its switch share a row at 320px. Were they any wider,
    // the switch would drop to a second row when the count arrives.
    <div data-nav-keep={views ? '' : undefined} data-testid="page-header">
      <div className="flex h-5 items-center md:h-9">{back}</div>
      <div className="flex min-h-[46px] flex-wrap items-center justify-between gap-x-1.5 gap-y-3 md:min-h-[68px] md:gap-x-3">
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 min-[360px]:gap-x-2.5 md:gap-x-3.5">
          <h1 className="min-w-0 font-light text-[34px] leading-[46px] tracking-[-0.03em] [overflow-wrap:anywhere] md:text-[56px] md:leading-[68px]">
            {title}
          </h1>
          {count}
        </div>
        {views}
      </div>
      {intro != null ? <p className="mt-2 max-w-2xl text-muted md:mt-3">{intro}</p> : null}
    </div>
  );
}

export interface PageCountProps {
  /** With its unit: 「2,380本」, "2,380 videos". */
  label: string;
  /**
   * What a phone shows instead, where a long unit would push the switch to a second row.
   * Screen readers always get the whole label.
   */
  phoneLabel?: string;
}

/** The small count beside a page's title. */
export function PageCount({ label, phoneLabel }: PageCountProps) {
  return (
    // `relative` keeps the read-out copy inside the page.
    <p
      className="relative whitespace-nowrap text-[15px] text-muted leading-none tabular-nums md:text-base md:leading-none"
      data-testid="page-count"
    >
      {phoneLabel ? (
        <>
          <span aria-hidden="true" className="md:hidden">
            {phoneLabel}
          </span>
          <span className="max-md:sr-only">{label}</span>
        </>
      ) : (
        label
      )}
    </p>
  );
}

/** Stands in for a count that waits for the address. It takes no room: nothing is to its right. */
export function PageCountFallback() {
  return <span aria-hidden="true" {...loadingPlaceholder} />;
}

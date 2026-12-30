/**
 * The skeleton of the list pages (#641), in one place so that they line up: `PageHeader`,
 * then the search, the filters and the list, all between the same two edges. Server and
 * client components both use these.
 */

/** The page's `<main>`. `PageHeader` brings the space at the top. */
export const LIST_PAGE =
  'mx-auto w-full max-w-[1280px] flex-1 px-5 pb-12 text-ink md:px-10 md:pb-16';

/** From the title row to the search, or to what takes its place. */
export const LIST_SEARCH = 'mt-3.5 md:mt-[22px]';

/** From the search to filters that are plain text: they have room of their own above them. */
export const LIST_FILTERS = 'mt-2 md:mt-3.5';

/** From the search to filters that are filled squares. */
export const LIST_CHIPS = 'mt-4 md:mt-5';

/** From the filters to the `ListCount`, and from that to its list. */
export const LIST_COUNT = 'mt-5';
export const LIST_AFTER_COUNT = 'mt-3';

/** Pictures that reach the edges of a phone's screen, and the page's edges from `md`. */
export const LIST_WALL = 'max-md:-mx-5';

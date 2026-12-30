/**
 * The look of the site's underlined search fields (#632), in one place so that every page
 * has the same. Not in `SearchField`, a client file: server components need these too.
 */

/**
 * The form. While someone types, its underline goes from 2px to 5px: a shadow, so nothing
 * moves. Only for the input: the × and the button have their own rings, and then the
 * line stays thin.
 */
export const SEARCH_LINE =
  'flex w-full items-center gap-3 border-accent border-b-2 has-[input:focus-visible]:shadow-[0_3px_0_var(--hs-accent)]';

/** As tall as the field with its line, for what takes the field's place (`/lives`). */
export const SEARCH_LINE_HEIGHT = 'min-h-[54px] md:min-h-16';

/**
 * Forced colours remove the shadow and show this transparent outline instead. It is
 * inside the input, clear of the line.
 */
export const SEARCH_INPUT =
  'min-h-[52px] font-light text-ink text-xl placeholder:text-muted focus-visible:outline-2 focus-visible:outline-transparent focus-visible:-outline-offset-2 md:min-h-[62px] md:text-[28px]';

/**
 * The small box in a talent's song list. The ring covers the border, so there is one line.
 * The × and the button have their own.
 */
export const SEARCH_BOX =
  'flex items-center gap-2 border border-white/25 pl-3 has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-focus has-[input:focus-visible]:-outline-offset-1';

/** In that box, which shows the focus. 16px: below that, an iPhone zooms the page in. */
export const SEARCH_INPUT_BOXED =
  'min-h-11 text-base placeholder:text-muted focus-visible:outline-none';

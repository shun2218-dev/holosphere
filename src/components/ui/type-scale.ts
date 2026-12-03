/**
 * The large, light type of the redesigned pages (#417), for the sections of a view
 * that has no boxed cards.
 */

/** A section's `h2`: 30px on phones, 44px from `md`. */
export const SECTION_HEADING =
  'font-light text-[30px] leading-[1.2] tracking-[-0.03em] md:text-[44px]';

/** The sentence under it that states the finding: 17px, 20px from `md`. */
export const SECTION_LEAD = 'text-[17px] leading-[1.6] md:text-xl';

/** A figure inside that sentence, set large. */
export const LEAD_FIGURE = 'font-light text-[34px] leading-none tracking-[-0.02em] md:text-[44px]';

/** A text button that shows more of a list: underlined, and tall enough to tap. */
export const MORE_BUTTON =
  'inline-flex min-h-11 items-center text-sm underline decoration-1 underline-offset-4 hover:text-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-focus';

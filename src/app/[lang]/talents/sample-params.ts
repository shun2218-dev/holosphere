import { TALENTS } from '@/data/hololive';

/**
 * The params the talent routes prerender at build: one talent, or one pair,
 * per locale. Every other id is rendered on its first request.
 *
 * With Cache Components, a page may read `params` outside `<Suspense>` only
 * when `generateStaticParams` returns at least one entry. The talent pages need
 * that to check an id before they stream, so that an unknown id is a real 404
 * (#284). Real ids, not placeholders, so the build checks the page as it is
 * rendered for a talent.
 */
export const SAMPLE_TALENT_ID = TALENTS[0].id;

/** The second id of the sample pair: a different talent from the first. */
export const SAMPLE_PARTNER_ID = TALENTS[1].id;

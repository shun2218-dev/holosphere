import { buildLlmsTxt } from '@/seo/llms-txt';
import { getSiteUrl } from '@/site';

/**
 * `/llms.txt` (#441): the site described for AI assistants (see
 * `src/seo/llms-txt.ts`). Static text with no database read, so it is prerendered
 * at build. The proxy's matcher skips it, like `robots.txt`, so it isn't sent to
 * `/en/llms.txt`.
 */
export function GET() {
  return new Response(buildLlmsTxt(getSiteUrl()), {
    headers: { 'content-type': 'text/plain; charset=utf-8' },
  });
}

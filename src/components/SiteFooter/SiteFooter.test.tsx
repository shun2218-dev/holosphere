import { renderToString } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));

import { HydratedSiteFooter, SiteFooter } from './SiteFooter';

describe('HydratedSiteFooter', () => {
  // #445: anything outside a Suspense boundary in the prerendered shell counts
  // towards React's 12,800-byte outlining line. A footer there pushed the nav's
  // boundary past it, and the resumed page then reused its part id: pages showed
  // their content twice. On the server the footer must add nothing.
  it('adds nothing to the server HTML', () => {
    expect(renderToString(<HydratedSiteFooter lang="ja" />)).toBe('');
  });

  it('is the footer once in the browser', () => {
    expect(renderToString(<SiteFooter lang="ja" pathname="/ja/tags" />)).toContain(
      'data-testid="site-footer"',
    );
  });
});

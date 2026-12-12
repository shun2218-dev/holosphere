import { expect, test } from '@playwright/test';

/**
 * Guards for issue #459: React's Fizz outlines completed Suspense boundaries once a
 * prerendered shell passes `progressiveChunkSize` (12,800 bytes by default), and the
 * resume then hands out the same `S:n` ids again. The page shows up twice, and without
 * JavaScript the outlined part (the nav, for one) stays in a `hidden` div.
 * `scripts/patch-next-chunk-size.mjs` raises the default. If it stops applying (a Next
 * upgrade, an install with `--ignore-scripts`), these fail.
 */

// Static pages, partly prerendered pages with request-time parts, and the long ones.
const ROUTES = [
  '/en',
  '/ja/tags',
  '/en/tags',
  '/ja/talents',
  '/ja/talents?branch=jp',
  '/ja/talents/pekora',
  '/en/music',
  '/en/branches/jp',
];

// Fizz writes segment ids in base 16 (S:9, S:a, …, S:1f).
const SEGMENT_ID = /\bid="(S:[0-9a-f]+)"/g;
const HIDDEN_SEGMENT = '<div hidden id="S:';
const NAV = 'data-testid="nav-music"';

test.describe('Streamed segments (#459)', () => {
  for (const route of ROUTES) {
    test(`${route}: each S:n id is used once and the nav is in the shell`, async ({ request }) => {
      const response = await request.get(route);
      expect(response.status()).toBe(200);
      const html = await response.text();

      const ids = [...html.matchAll(SEGMENT_ID)].map((match) => match[1]);
      const repeated = [...new Set(ids.filter((id, index) => ids.indexOf(id) !== index))];
      expect(repeated, `S:n ids used more than once on ${route}`).toEqual([]);

      // The nav is part of the shell, not a segment the browser has to move in with JS.
      const nav = html.indexOf(NAV);
      expect(nav, `nav on ${route}`).toBeGreaterThan(-1);
      const firstHidden = html.indexOf(HIDDEN_SEGMENT);
      if (firstHidden !== -1) expect(nav).toBeLessThan(firstHidden);
    });
  }

  test.describe('without JavaScript', () => {
    test.use({ javaScriptEnabled: false });

    test('the nav on /ja/tags is visible', async ({ page }) => {
      await page.goto('/ja/tags');
      await expect(page.getByTestId('nav-music')).toBeVisible();
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    });
  });
});

import { expect, test } from '@playwright/test';

/** Every kind of page below a list (#701), but a song's: the seed has none (`page.test.tsx`). */
const PAGES = [
  '/ja/branches/jp',
  '/en/talents/pekora',
  '/ja/talents/pekora/music',
  '/en/talents/pekora/with/marine',
  '/ja/lives/aqua-iro-super-dream',
  '/ja/tags/collab',
];

test.describe('The breadcrumb trail (#701)', () => {
  // One list makes both (#701).
  for (const path of PAGES) {
    test(`${path} shows the trail that it describes to search engines`, async ({ page }) => {
      await page.goto(path);
      const trail = page.getByTestId('breadcrumb');
      const described = await page
        .locator('script[type="application/ld+json"]')
        .evaluateAll((scripts) =>
          scripts
            .map((script) => JSON.parse(script.textContent ?? '{}'))
            .find((data) => data['@type'] === 'BreadcrumbList')
            .itemListElement.map(({ name, item }: { name: string; item: string }) => ({
              name,
              path: new URL(item).pathname,
            })),
        );
      const names = trail.getByRole('listitem').locator('a, [aria-current="page"]');
      await expect(names).toHaveText(described.map(({ name }: { name: string }) => name));
      const paths = await trail
        .getByRole('link')
        .evaluateAll((links) =>
          links.map((link) => new URL((link as HTMLAnchorElement).href).pathname),
        );
      expect(paths).toEqual(described.slice(0, -1).map(({ path }: { path: string }) => path));
    });
  }

  // Beside pictures from 1024px, and before them below that.
  for (const width of [320, 390, 768, 1024, 1280]) {
    test(`it is at one place on every page at ${width}px, clear of the rest`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      const places = new Set<string>();
      for (const path of PAGES) {
        await page.goto(path);
        // It can still be on its way in, hidden, when the page has loaded.
        await expect(page.getByTestId('breadcrumb')).toBeVisible();
        const seen = await page.getByTestId('breadcrumb').evaluate((nav) => {
          const boxOf = (element: Element) => element.getBoundingClientRect();
          const list = boxOf(nav.querySelector('ol') as Element);
          const end = boxOf(nav.querySelector('li:last-child') as Element).right;
          const covered = [...document.querySelectorAll('main h1, main [data-testid$="-art"]')]
            .map(boxOf)
            .filter((box) => box.top < list.bottom && box.left < end && box.right > list.left);
          // How much of each link's height answers a tap: the site's nav covers its top.
          const heights = [...nav.querySelectorAll('a')].map((link) => {
            const { left, width: wide, top } = boxOf(link);
            return Array.from({ length: 80 }, (_, y) =>
              link.contains(document.elementFromPoint(left + wide / 2, top + y)),
            ).filter(Boolean).length;
          });
          return {
            place: [list.x, list.y, list.height].join(),
            covered: covered.length,
            lowest: Math.min(...heights),
            sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          };
        });
        places.add(seen.place);
        expect(seen.covered, path).toBe(0);
        expect(seen.lowest, path).toBeGreaterThanOrEqual(43);
        expect(seen.sideways, path).toBeLessThanOrEqual(0);
      }
      expect([...places]).toHaveLength(1);
    });
  }
});

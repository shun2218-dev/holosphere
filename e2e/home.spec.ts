import { expect, test } from '@playwright/test';

test.describe('HoloSphere dashboard', () => {
  test.beforeEach(async ({ page }) => {
    // Visit the locale-prefixed home directly so the suite doesn't depend on
    // Accept-Language negotiation in the proxy.
    await page.goto('/en');
  });

  test('redirects a locale-less path to a prefixed locale', async ({ page }) => {
    await page.goto('/');
    await expect(page).toHaveURL(/\/(en|ja)$/);
    await expect(page.getByRole('heading', { name: /HoloSphere/i, level: 1 })).toBeVisible();
  });

  test('renders the header and both visualizations', async ({ page }) => {
    await expect(page.getByRole('heading', { name: /HoloSphere/i, level: 1 })).toBeVisible();
    await expect(page.getByTestId('collaboration-graph')).toBeVisible();
    await expect(page.getByTestId('stream-timeline')).toBeVisible();
  });

  test('selecting a talent in the graph toggles aria-pressed', async ({ page }) => {
    const node = page.getByTestId('graph-node-pekora');
    await expect(node).toHaveAttribute('aria-pressed', 'false');
    await node.click();
    await expect(node).toHaveAttribute('aria-pressed', 'true');
  });

  test('filtering the timeline by tag narrows the buckets', async ({ page }) => {
    const timeline = page.getByTestId('stream-timeline');
    // Pick week granularity explicitly: the default is month, under which the
    // small seeded sample (all within one month) collapses to a single bucket.
    // Week keeps multiple buckets so the narrowing is observable.
    await timeline.getByRole('button', { name: 'week', exact: true }).click();
    const initialBuckets = await timeline.getByTestId(/^bucket-/).count();
    expect(initialBuckets).toBeGreaterThan(1);

    await page.getByTestId('tag-apex').click();
    const filteredBuckets = await timeline.getByTestId(/^bucket-/).count();
    expect(filteredBuckets).toBeLessThan(initialBuckets);
  });
});

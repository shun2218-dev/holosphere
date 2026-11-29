import { expect, test } from '@playwright/test';

test.describe('Home hub', () => {
  test('redirects a locale-less path to a prefixed locale', async ({ page }) => {
    await page.goto('/');
    await expect(page).toHaveURL(/\/(en|ja)$/);
    await expect(page.getByRole('heading', { name: /HoloSphere/i, level: 1 })).toBeVisible();
  });

  test('one search leads to the results', async ({ page }) => {
    await page.goto('/ja');
    await page.getByTestId('music-search-input').fill('ビビデバ');
    await page.getByTestId('music-search-input').press('Enter');
    await expect(page).toHaveURL(/\/ja\/music\?q=/);
    await expect(page.getByTestId('music-search-input')).toHaveValue('ビビデバ');
  });

  test('links to every other view, and the brand returns here', async ({ page }) => {
    await page.goto('/en');
    await expect(page.getByTestId('home-activity')).toHaveAttribute(
      'href',
      '/en/talents?view=activity',
    );
    await expect(page.getByTestId('home-tags')).toHaveAttribute('href', '/en/tags');

    await page.getByTestId('home-collab').click();
    await expect(page).toHaveURL(/\/en\/talents\?view=collab$/);
    await page.getByTestId('nav-brand').click();
    await expect(page).toHaveURL(/\/en$/);
  });
});

test.describe('Phone navigation', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('the menu works with the keyboard, and Escape returns to its button', async ({ page }) => {
    await page.goto('/ja');
    const nav = page.getByRole('navigation', { name: 'Primary' });
    await expect(nav.getByRole('link', { name: '楽曲' })).toBeVisible();
    await expect(nav.getByRole('link', { name: 'タグ' })).toBeHidden();

    const toggle = nav.getByRole('button', { name: 'メニュー' });
    await toggle.focus();
    await page.keyboard.press('Enter');
    await expect(nav.getByRole('link', { name: 'タグ' })).toBeVisible();
    await page.keyboard.press('Tab');
    await expect(nav.getByRole('link', { name: 'タグ' })).toBeFocused();

    await page.keyboard.press('Escape');
    await expect(nav.getByRole('link', { name: 'タグ' })).toBeHidden();
    await expect(toggle).toBeFocused();
  });
});

test.describe('Retired routes', () => {
  // The two routes the OOUI restructure removed. Links shared before it must
  // still land somewhere sensible — that is the whole point of the 308.
  test('/orbit and /analytics resolve to their presentations', async ({ page }) => {
    await page.goto('/en/orbit');
    await expect(page).toHaveURL(/\/en\/talents\?view=collab$/);
    await page.goto('/en/analytics');
    await expect(page).toHaveURL(/\/en\/talents\?view=activity$/);
  });
});

test.describe('Collaboration Orbit', () => {
  test.beforeEach(async ({ page }) => {
    // Visit the locale-prefixed path directly so the suite doesn't depend on
    // Accept-Language negotiation in the proxy.
    await page.goto('/en/talents?view=collab');
  });

  test('renders the header and both visualizations', async ({ page }) => {
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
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

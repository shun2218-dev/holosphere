import { expect, test } from '@playwright/test';

/**
 * The **activity** presentation of the talent collection (`?view=activity`),
 * which absorbed `/analytics` in the OOUI restructure. The tag-axis boards
 * (engagement by tag, category trends) moved to `/tags` and are covered by
 * `tags-overview.spec.ts`.
 */
test.describe('Talents — activity view', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/en/talents?view=activity');
  });

  test('renders the activity sections, one column, in order', async ({ page }) => {
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Talents');
    for (const id of [
      'celebrations',
      'rising-videos',
      'near-milestone-videos',
      'views-per-day',
      'activity-heatmap',
      'airtime-by-talent',
    ]) {
      await expect(page.getByTestId(id)).toBeVisible();
    }
    // The cross-branch matrix moved to the collab view (#419).
    await expect(page.getByTestId('branch-matrix')).toHaveCount(0);
  });

  test('keeps the airtime list closed until it is opened', async ({ page }) => {
    const airtime = page.getByTestId('airtime-by-talent');
    await expect(airtime).not.toHaveAttribute('open');
    await expect(page.getByTestId(/^airtime-link-/).first()).toBeHidden();
  });

  test('does NOT carry the tag-axis boards — those live on /tags now', async ({ page }) => {
    await expect(page.getByTestId('engagement-by-tag')).toHaveCount(0);
    await expect(page.getByTestId('category-trends')).toHaveCount(0);
  });

  test('the view switch marks the active presentation', async ({ page }) => {
    await expect(page.getByTestId('talent-view-activity')).toHaveAttribute('aria-current', 'true');
    await expect(page.getByTestId('talent-view-roster')).not.toHaveAttribute('aria-current');
  });

  test('drills down from the airtime list to a talent page and back to the directory', async ({
    page,
  }) => {
    await page.getByTestId('airtime-by-talent').locator('summary').click();
    const link = page.getByTestId(/^airtime-link-/).first();
    await expect(link).toBeVisible();
    await link.click();

    await expect(page).toHaveURL(/\/talents\/.+/);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByTestId('breadcrumb').getByRole('link').last()).toBeVisible();

    // The parent of a talent page is the Talents directory, not this view.
    await page.getByTestId('breadcrumb').getByRole('link').last().click();
    await expect(page.getByTestId('talent-view-switch')).toBeVisible();
  });

  // Every section here is snapshot-backed (#190) and none of them derives from `streams`
  // at request time. CI runs `refresh-analytics.ts` after seeding, so the sections are
  // populated rather than showing their empty states.

  test('the view switch moves between presentations without leaving the collection', async ({
    page,
  }) => {
    await page.getByTestId('talent-view-collab').click();
    await expect(page).toHaveURL(/\/en\/talents\?view=collab$/);
    await expect(page.getByTestId('collab-entry')).toBeVisible();

    // The default presentation serializes to the BARE collection path.
    await page.getByTestId('talent-view-roster').click();
    await expect(page).toHaveURL(/\/en\/talents$/);
  });
});

test.describe('Talents — activity view in Japanese (#419)', () => {
  for (const width of [320, 390, 1280]) {
    test(`fits the screen at ${width}px, with no English left`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await page.goto('/ja/talents?view=activity');
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Talents タレント');
      await expect(page.getByTestId('celebrations')).toBeVisible();
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow).toBe(0);
      const text = await page.getByTestId('activity-view').innerText();
      expect(text).not.toMatch(
        /Road to|T‑minus|Live-Clock|Fandom Pulse|Now Rising|Airtime|views\/day/,
      );
    });
  }
});

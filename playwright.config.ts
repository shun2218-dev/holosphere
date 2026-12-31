import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end tests run against a production build of the Next.js app.
 * Storybook story-level interaction tests live in Vitest (browser mode);
 * this config is reserved for full-page user journeys.
 */
export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: 'http://localhost:3100',
    trace: 'on-first-retry',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    // CI has just built the site in its own step.
    command: `${process.env.CI ? '' : 'npm run build && '}npx next start -p 3100`,
    url: 'http://localhost:3100',
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
});

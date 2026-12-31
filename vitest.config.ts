import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { storybookTest } from '@storybook/addon-vitest/vitest-plugin';
import react from '@vitejs/plugin-react';
import { playwright } from '@vitest/browser-playwright';
import { defineConfig } from 'vitest/config';

const dirname =
  typeof __dirname !== 'undefined' ? __dirname : path.dirname(fileURLToPath(import.meta.url));

// `.storybook/preview.tsx` loads the site's font. Next reads its CSS from this file
// instead of Google Fonts, so the story tests don't need the network for it.
process.env.NEXT_FONT_GOOGLE_MOCKED_RESPONSES = path.join(dirname, '.storybook/font-mock.cjs');

// Two projects:
//  - "unit": fast jsdom runner for the pure domain layer and component logic.
//  - "storybook": runs every story as a browser test (Storybook + Playwright).
// More info: https://storybook.js.org/docs/next/writing-tests/integrations/vitest-addon
export default defineConfig({
  // Pre-bundle the Next client deps the components import (e.g. `next/link` in the
  // `AirtimeByTalent` and `Celebrations`). Without this, the storybook browser
  // runner discovers them mid-run, re-optimizes, and reloads a test — a flaky
  // "Failed to fetch dynamically imported module" on a cold cache (e.g. in CI).
  optimizeDeps: {
    include: ['next/form', 'next/link', 'next/navigation', 'framer-motion'],
  },
  test: {
    projects: [
      {
        extends: true,
        plugins: [react()],
        resolve: {
          alias: { '@': path.join(dirname, 'src') },
        },
        test: {
          name: 'unit',
          environment: 'jsdom',
          // The Storybook project's plugin defines Next's build flags for this project too.
          // With this one on, `next/og` loads modules that only exist in a Next build.
          env: { __NEXT_CACHE_COMPONENTS: '' },
          globals: true,
          setupFiles: ['./vitest.setup.ts'],
          include: ['src/**/*.{test,spec}.{ts,tsx}', 'scripts/**/*.test.ts'],
          exclude: ['src/**/*.stories.*', 'e2e/**', 'node_modules/**'],
        },
      },
      {
        extends: true,
        plugins: [
          // The plugin will run tests for the stories defined in your Storybook config
          // See options at: https://storybook.js.org/docs/next/writing-tests/integrations/vitest-addon#storybooktest
          storybookTest({ configDir: path.join(dirname, '.storybook') }),
        ],
        test: {
          name: 'storybook',
          browser: {
            enabled: true,
            headless: true,
            provider: playwright({}),
            instances: [{ browser: 'chromium' }],
          },
        },
      },
    ],
  },
});

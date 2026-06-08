import type { Preview } from '@storybook/nextjs-vite';

// Load the app's global Tailwind v4 stylesheet so utility classes resolve inside
// Storybook (otherwise Tailwind-driven components like StreamTimeline render
// unstyled). Processed by @tailwindcss/postcss via the Vite framework.
import '../src/app/globals.css';

const preview: Preview = {
  parameters: {
    controls: {
      matchers: {
        color: /(background|color)$/i,
        date: /Date$/i,
      },
    },

    a11y: {
      // 'todo' - show a11y violations in the test UI only
      // 'error' - fail CI on a11y violations
      // 'off' - skip a11y checks entirely
      test: 'todo',
    },
  },
};

export default preview;

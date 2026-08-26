import type { Preview } from '@storybook/nextjs-vite';

// Load the app's global Tailwind v4 stylesheet so utility classes resolve inside
// Storybook (otherwise Tailwind-driven components like StreamTimeline render
// unstyled). Processed by @tailwindcss/postcss via the Vite framework.
import '../src/app/globals.css';

const preview: Preview = {
  /*
   * The app pins `data-theme="dark"` on <html> (see `app/[lang]/layout.tsx`):
   * this site is dark-only and has no light design. Storybook renders stories
   * outside that layout, so without this decorator the sashigane tokens fall
   * back to their light values via `prefers-color-scheme` and every surface
   * inverts — on a dark-only component set that reads as broken, not as a theme.
   */
  decorators: [
    (Story) => (
      <div data-theme="dark">
        <Story />
      </div>
    ),
  ],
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

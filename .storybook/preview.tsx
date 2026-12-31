import type { Preview } from '@storybook/nextjs-vite';
import { IBM_Plex_Sans_JP } from 'next/font/google';

// Load the app's global Tailwind v4 stylesheet so utility classes resolve inside
// Storybook (otherwise Tailwind-driven components like BranchMatrix render
// unstyled). Processed by @tailwindcss/postcss via the Vite framework. It also
// sets the page's background and text colour, so stories don't have to.
import '../src/app/globals.css';

import { type JoinedSentencesParameter, storyJoinedSentences } from '../src/i18n/sentences';

/*
 * The same options as `src/app/[lang]/layout.tsx`; `src/app/font.test.ts` checks
 * that they match. The call isn't shared because, in a test build, moving it to
 * a shared file changed the font's class name on <html>. The story tests don't
 * load the font (see `font-mock.cjs`).
 */
const plex = IBM_Plex_Sans_JP({
  variable: '--font-plex',
  weight: ['300', '400', '500'],
  subsets: ['latin'],
  preload: false,
});

// On <html>, like the layout, so anything rendered outside the story gets them too.
document.documentElement.classList.add(plex.variable, 'antialiased');

const preview: Preview = {
  /*
   * After every story: no sentence runs straight into the next, as in
   * "wrong.Videos" (#431). That happens when two dictionary strings are put side
   * by side without `joinSentences`.
   *
   * It reads only the text a person can see: `innerText`, the text as laid out.
   * Hidden elements (`display: none`, such as the phone-only or PC-only copy at
   * the story's width) are left out, and separate blocks don't count as joined.
   * So a line that only shows at another width is checked only by a story at
   * that width.
   *
   * A story can turn it off with `parameters: { joinedSentences: false }`, or
   * allow joins that are right (a video title as it was posted) with
   * `parameters: { joinedSentences: { allow: ['New.S'] } }`, written as the failure prints it. "feat.", "ft.",
   * "vs." and domain names always pass (`findJoinedSentences`).
   */
  afterEach: ({ canvasElement, parameters }) => {
    const joined = storyJoinedSentences(
      canvasElement.innerText,
      parameters.joinedSentences as JoinedSentencesParameter,
    );
    if (joined.length > 0) {
      throw new Error(`Sentences run together without a space: ${joined.join(', ')}`);
    }
  },
  parameters: {
    // The site's pages in the order of its nav, each list before the page it opens, then the
    // frame of every page, what several pages share, and the small parts. By name in a group.
    options: {
      storySort: {
        method: 'alphabetical',
        order: [
          'Home',
          'Music',
          'Talents',
          'Activity',
          'Collab',
          'Talent',
          'Branches',
          'Lives',
          'Tags',
          'Site',
          'Shared',
          'UI',
        ],
      },
    },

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

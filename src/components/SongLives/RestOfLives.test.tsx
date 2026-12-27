import { act, fireEvent, render, screen } from '@testing-library/react';
import { Activity } from 'react';
import { expect, it } from 'vitest';

import { RestOfLives } from './RestOfLives';

const page = (mode: 'visible' | 'hidden') => (
  <Activity mode={mode}>
    <RestOfLives label="more">
      <li>
        <a href="#sixth">sixth</a>
      </li>
      <li>
        <a href="#seventh">seventh</a>
      </li>
    </RestOfLives>
  </Activity>
);

it('moves the focus to the first older live once, not again when the reader comes back', async () => {
  const { rerender } = render(page('visible'));
  fireEvent.click(screen.getByTestId('song-lives-more'));
  expect(screen.getByText('sixth')).toHaveFocus();

  // They open another live (Next keeps the page in a hidden Activity), then press Back.
  screen.getByText('seventh').focus();
  await act(async () => rerender(page('hidden')));
  await act(async () => rerender(page('visible')));
  expect(screen.getByText('seventh')).toBeVisible();
  expect(screen.getByText('sixth')).not.toHaveFocus();
});

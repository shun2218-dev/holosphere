import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { SearchField } from './SearchField';

const clear = () => screen.queryByRole('button', { name: 'Clear the text' });

describe('<SearchField />', () => {
  it('has no × in the HTML from the server, where it could not work', () => {
    const html = renderToString(<SearchField clearLabel="Clear the text" defaultValue="miko" />);
    expect(html).toContain('miko');
    expect(html).not.toContain('<button');
    // The browser's own is still there, for a page without scripts.
    expect(html).not.toContain('search-cancel-button');
  });

  it('empties the field and keeps focus there, without sending the form', async () => {
    const user = userEvent.setup();
    const submit = vi.fn();
    render(
      <form onSubmit={submit}>
        <SearchField clearLabel="Clear the text" defaultValue="miko" />
      </form>,
    );
    await user.click(clear() as HTMLElement);
    expect(screen.getByRole('searchbox')).toHaveValue('');
    expect(screen.getByRole('searchbox')).toHaveFocus();
    expect(clear()).toBeNull();
    expect(submit).not.toHaveBeenCalled();
  });

  it('sees text typed before the scripts ran', () => {
    const field = <SearchField clearLabel="Clear the text" />;
    const container = document.createElement('div');
    container.innerHTML = renderToString(field);
    document.body.append(container);
    (container.querySelector('input') as HTMLInputElement).value = 'miko';
    render(field, { container, hydrate: true });
    expect(screen.getByRole('searchbox')).toHaveValue('miko');
    expect(clear()).not.toBeNull();
    // One × only.
    expect(screen.getByRole('searchbox').className).toContain('search-cancel-button]:hidden');
  });
});

/** A search that arrives in the same page, as `next/form` and the back button make it. */
describe('<SearchField /> after a search in the same page', () => {
  const field = (query: string, result = '') => (
    <form onSubmit={(event) => event.preventDefault()}>
      <SearchField clearLabel="Clear the text" defaultValue={query} result={result} />
    </form>
  );
  const box = () => screen.getByRole('searchbox');

  afterEach(() => vi.unstubAllGlobals());

  it('follows the address: back, forward, or a link that clears the search', () => {
    const { rerender } = render(field(''));
    rerender(field('miko'));
    expect(box()).toHaveValue('miko');
    expect(clear()).not.toBeNull();
    rerender(field(''));
    expect(box()).toHaveValue('');
    expect(clear()).toBeNull();
  });

  it('keeps the text and the focus of the search that was sent', async () => {
    const user = userEvent.setup();
    const { rerender } = render(field(''));
    await user.type(box(), 'miko{Enter}');
    rerender(field('miko'));
    expect(box()).toHaveValue('miko');
    expect(box()).toHaveFocus();
  });

  it('leaves alone what someone types while the results load', async () => {
    const user = userEvent.setup();
    const { rerender } = render(field(''));
    await user.type(box(), 'miko{Enter}');
    await user.type(box(), ' suisei');
    rerender(field('miko'));
    expect(box()).toHaveValue('miko suisei');
  });

  it('stays empty when × is pressed while the results load', async () => {
    const user = userEvent.setup();
    const { rerender } = render(field(''));
    await user.type(box(), 'miko{Enter}');
    await user.click(clear() as HTMLElement);
    rerender(field('miko'));
    expect(box()).toHaveValue('');
    expect(clear()).toBeNull();
    // Back, then forward: the box follows again.
    rerender(field(''));
    expect(box()).toHaveValue('');
    rerender(field('miko'));
    expect(box()).toHaveValue('miko');
  });

  it('follows back to an earlier search after ×', async () => {
    const user = userEvent.setup();
    const { rerender } = render(field('suisei'));
    rerender(field('miko'));
    await user.click(clear() as HTMLElement);
    rerender(field('suisei'));
    expect(box()).toHaveValue('suisei');
  });

  it('reads out the new count when a filter changes it, and leaves the box alone', async () => {
    const user = userEvent.setup();
    const { rerender } = render(field('miko', '3 videos'));
    await user.type(box(), ' su');
    rerender(field('miko', 'No videos'));
    expect(screen.getByRole('status')).toHaveTextContent('No videos');
    expect(box()).toHaveValue('miko su');
    // The same count again is no news, and is still true.
    rerender(field('miko', 'No videos'));
    expect(screen.getByRole('status')).toHaveTextContent('No videos');
  });

  it('reads out the count of another search again when it is the same', () => {
    const { rerender } = render(field('', '9 videos'));
    rerender(field('miko', '1 video'));
    const first = screen.getByText('1 video');
    rerender(field('suisei', '1 video'));
    // A new element with the same words: that is what gets it read out again.
    expect(screen.getByText('1 video')).not.toBe(first);
  });

  it('reads out what was found, but nothing on arrival', () => {
    const { rerender } = render(field('', '16 videos'));
    expect(screen.getByRole('status')).toHaveTextContent(/^$/);
    rerender(field('miko', '3 videos'));
    expect(screen.getByRole('status')).toHaveTextContent('3 videos');
  });

  it.each([
    ['closes the keyboard of a touch screen', true],
    ['keeps the focus with a mouse', false],
  ])('%s when the search is sent', async (_, coarse) => {
    vi.stubGlobal('matchMedia', () => ({ matches: coarse }));
    const user = userEvent.setup();
    render(field(''));
    await user.type(box(), 'miko{Enter}');
    expect(document.activeElement === box()).toBe(!coarse);
  });
});

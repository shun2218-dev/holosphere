import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderToString } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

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

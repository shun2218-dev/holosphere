import { act, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useHeaderMenu } from './useHeaderMenu';

function Menu() {
  const menu = useHeaderMenu();
  return (
    <>
      <button ref={menu.triggerRef} type="button" onClick={menu.show}>
        open
      </button>
      <dialog ref={menu.dialogRef} onClose={menu.onClosed} data-testid="dialog">
        <a href="/ja">first</a>
        <button ref={menu.closeRef} type="button" onClick={menu.close}>
          close
        </button>
      </dialog>
      <output>{menu.open ? 'open' : 'closed'}</output>
    </>
  );
}

const press = (name: string) => act(async () => screen.getByText(name).click());
const dialog = () => screen.getByTestId<HTMLDialogElement>('dialog');
const root = document.documentElement;

function expectClosed() {
  expect(screen.getByRole('status')).toHaveTextContent('closed');
  expect(dialog().open).toBe(false);
  expect(root).not.toHaveAttribute('data-menu-open');
  expect(root.style.getPropertyValue('--hs-scrollbar')).toBe('');
  expect(screen.getByText('open', { selector: 'button' })).toHaveFocus();
}

const open = () => act(async () => screen.getByText('open', { selector: 'button' }).click());

describe('useHeaderMenu', () => {
  it('opens the dialog, stops the page and focuses the ×, not the first link', async () => {
    render(<Menu />);
    expect(dialog().open).toBe(false);
    await open();
    expect(dialog().open).toBe(true);
    expect(root).toHaveAttribute('data-menu-open');
    expect(screen.getByText('close')).toHaveFocus();
  });

  it('closes, lets the page scroll and gives the focus back to the button', async () => {
    render(<Menu />);
    await open();
    await press('close');
    expectClosed();
  });

  it('follows the browser closing the dialog by itself (Escape)', async () => {
    render(<Menu />);
    await open();
    await act(async () => dialog().close());
    expectClosed();
  });

  it('stays open when the last closing is only told after it opened again', async () => {
    render(<Menu />);
    await open();
    await act(async () => {
      dialog().dispatchEvent(new Event('close'));
    });
    expect(screen.getByRole('status')).toHaveTextContent('open');
  });

  it('closes on back and forward', async () => {
    render(<Menu />);
    await open();
    await act(async () => {
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expectClosed();
  });

  it('leaves nothing behind when the header goes while it is open', async () => {
    const { unmount } = render(<Menu />);
    await open();
    unmount();
    expect(root).not.toHaveAttribute('data-menu-open');
  });
});

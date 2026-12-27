import { fireEvent, render, screen } from '@testing-library/react';
import { Activity, type AnchorHTMLAttributes } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { ClearChoiceLink } from './ClearChoiceLink';

vi.mock('next/link', () => ({
  useLinkStatus: () => ({ pending: false }),
  default: ({
    scroll: _scroll,
    onNavigate,
    ...rest
  }: AnchorHTMLAttributes<HTMLAnchorElement> & { scroll?: boolean; onNavigate?: () => void }) => (
    // biome-ignore lint/a11y/noStaticElementInteractions: stands in for Link.
    <a
      {...rest}
      // biome-ignore lint/a11y/useValidAnchor: stands in for Link.
      onClick={(event) => {
        event.preventDefault();
        // Like Link: a click for a new tab doesn't navigate here.
        if (!event.metaKey) onNavigate?.();
      }}
    />
  ),
}));

const Page = ({ chosen }: { chosen: boolean }) => (
  <>
    <button type="button">ほかの操作</button>
    <h2 id="heading" tabIndex={-1}>
      セットリスト
    </h2>
    {chosen ? <ClearChoiceLink href="/ja" label="常闇トワの選択を外す" focusId="heading" /> : null}
  </>
);

const link = () => screen.getByRole('link', { name: '常闇トワの選択を外す' });

describe('<ClearChoiceLink />', () => {
  it('moves focus on once pressing it took it away', () => {
    const { rerender } = render(<Page chosen />);
    expect(link()).toHaveAttribute('title', '常闇トワの選択を外す');
    fireEvent.click(link());
    expect(screen.getByRole('heading')).not.toHaveFocus();
    rerender(<Page chosen={false} />);
    expect(screen.getByRole('heading')).toHaveFocus();
  });

  it('leaves focus alone when something else took it away', () => {
    const { rerender } = render(<Page chosen />);
    rerender(<Page chosen={false} />);
    expect(document.body).toHaveFocus();
  });

  it('leaves focus alone after a click for a new tab', () => {
    const { rerender } = render(<Page chosen />);
    fireEvent.click(link(), { metaKey: true });
    rerender(<Page chosen={false} />);
    expect(document.body).toHaveFocus();
  });

  // The page takes its time: the reader goes on before it comes.
  it.each([true, false])('leaves focus where it went meanwhile (link focused: %s)', (focused) => {
    const { rerender } = render(<Page chosen />);
    if (focused) link().focus();
    fireEvent.click(link());
    const other = screen.getByRole('button', { name: 'ほかの操作' });
    other.focus();
    rerender(<Page chosen={false} />);
    expect(other).toHaveFocus();
  });

  it('leaves focus alone when they only left the link', () => {
    const { rerender } = render(<Page chosen />);
    link().focus();
    fireEvent.click(link());
    link().blur();
    rerender(<Page chosen={false} />);
    expect(document.body).toHaveFocus();
  });

  it('moves focus on from a focused link', () => {
    const { rerender } = render(<Page chosen />);
    link().focus();
    fireEvent.click(link());
    rerender(<Page chosen={false} />);
    expect(screen.getByRole('heading')).toHaveFocus();
  });

  it('skips a hidden page with the same id', () => {
    const { container, rerender } = render(<Page chosen />);
    const hidden = document.createElement('h2');
    hidden.id = 'heading';
    hidden.tabIndex = -1;
    // jsdom focuses hidden elements; a browser doesn't.
    hidden.focus = () => {};
    container.before(hidden);
    fireEvent.click(link());
    rerender(<Page chosen={false} />);
    expect(screen.getAllByRole('heading')[1]).toHaveFocus();
    hidden.remove();
  });

  it('leaves focus alone when its page is hidden for another', () => {
    const page = (mode: 'visible' | 'hidden') => (
      <>
        <Activity mode={mode}>
          <ClearChoiceLink href="/ja" label="常闇トワの選択を外す" focusId="heading" />
        </Activity>
        <h2 id="heading" tabIndex={-1}>
          ほかのライブ
        </h2>
      </>
    );
    const { rerender } = render(page('visible'));
    fireEvent.click(link());
    rerender(page('hidden'));
    expect(document.body).toHaveFocus();
  });

  it('leaves focus alone when Back came before the page did', () => {
    const { rerender } = render(<Page chosen />);
    fireEvent.click(link());
    fireEvent.popState(window);
    rerender(<Page chosen={false} />);
    expect(document.body).toHaveFocus();
  });
});

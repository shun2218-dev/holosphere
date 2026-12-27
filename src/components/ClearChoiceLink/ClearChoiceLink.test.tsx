import { fireEvent, render, screen } from '@testing-library/react';
import type { AnchorHTMLAttributes } from 'react';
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

  it('leaves focus alone when Back came before the page did', () => {
    const { rerender } = render(<Page chosen />);
    fireEvent.click(link());
    fireEvent.popState(window);
    rerender(<Page chosen={false} />);
    expect(document.body).toHaveFocus();
  });
});

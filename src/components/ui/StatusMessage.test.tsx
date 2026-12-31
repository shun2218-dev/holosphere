import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { StatusMessage } from './StatusMessage';

describe('StatusMessage (#528)', () => {
  it('is there before any result', () => {
    render(<StatusMessage turn={0}>{null}</StatusMessage>);
    expect(screen.getByRole('status')).toHaveTextContent('');
  });

  it('puts the same words in again for a second result, and holds them back in between', () => {
    const at = (turn: number, busy: boolean) => (
      <StatusMessage turn={turn} busy={busy}>
        <p>失敗</p>
      </StatusMessage>
    );
    const { rerender } = render(at(1, false));
    const area = screen.getByRole('status');
    const first = screen.getByText('失敗');

    rerender(at(1, true));
    // Still seen, but nothing in the area for a screen reader.
    expect(screen.getByText('失敗')).toBe(first);
    expect(first.parentElement).toHaveAttribute('aria-hidden', 'true');

    rerender(at(2, false));
    expect(screen.getByRole('status')).toBe(area);
    expect(screen.getByText('失敗')).not.toBe(first);
    expect(screen.getByText('失敗').parentElement).not.toHaveAttribute('aria-hidden');
  });
});

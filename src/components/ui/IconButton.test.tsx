import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { IconButton } from './IconButton';

describe('IconButton', () => {
  it('is not a submit button unless it is asked to be', () => {
    render(<IconButton>Click</IconButton>);
    const el = screen.getByRole('button', { name: 'Click' });
    expect(el).toHaveAttribute('type', 'button');
  });

  it('is a 44px square, and merges className', () => {
    render(<IconButton className="extra">☰</IconButton>);
    const el = screen.getByRole('button');
    expect(el).toHaveClass('grid', 'h-11', 'w-11', 'extra');
  });

  it('forwards onClick and aria attributes', () => {
    const onClick = vi.fn();
    render(
      <IconButton aria-expanded aria-controls="menu" onClick={onClick}>
        Menu
      </IconButton>,
    );
    const el = screen.getByRole('button', { name: 'Menu' });
    expect(el).toHaveAttribute('aria-expanded', 'true');
    expect(el).toHaveAttribute('aria-controls', 'menu');
    fireEvent.click(el);
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});

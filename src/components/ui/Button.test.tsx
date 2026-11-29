import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { Button } from './Button';

describe('Button', () => {
  it('defaults to type="button" with the ghost variant', () => {
    render(<Button>Click</Button>);
    const el = screen.getByRole('button', { name: 'Click' });
    expect(el).toHaveAttribute('type', 'button');
    expect(el).toHaveClass('rounded-control');
  });

  it('applies the icon variant and merges className', () => {
    render(
      <Button variant="icon" className="extra">
        ☰
      </Button>,
    );
    const el = screen.getByRole('button');
    expect(el).toHaveClass('grid', 'h-11', 'w-11', 'extra');
  });

  it('forwards onClick and aria attributes', () => {
    const onClick = vi.fn();
    render(
      <Button aria-expanded aria-controls="menu" onClick={onClick}>
        Menu
      </Button>,
    );
    const el = screen.getByRole('button', { name: 'Menu' });
    expect(el).toHaveAttribute('aria-expanded', 'true');
    expect(el).toHaveAttribute('aria-controls', 'menu');
    fireEvent.click(el);
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});

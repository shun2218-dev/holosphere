import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { Badge } from './Badge';

describe('Badge', () => {
  it('renders its children inside a rounded pill (md by default)', () => {
    render(<Badge data-testid="badge">gen 0</Badge>);
    const el = screen.getByTestId('badge');
    expect(el).toHaveClass('rounded-full', 'bg-white/10', 'px-3', 'py-1', 'text-sm');
    expect(el).toHaveTextContent('gen 0');
  });

  it('applies the compact `sm` size and merges className', () => {
    render(
      <Badge size="sm" className="extra" data-testid="badge">
        JP
      </Badge>,
    );
    const el = screen.getByTestId('badge');
    expect(el).toHaveClass('px-2', 'py-0.5', 'text-xs', 'extra');
  });
});

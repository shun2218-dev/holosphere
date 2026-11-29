import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { Badge } from './Badge';

describe('Badge', () => {
  it('renders its children inside a rounded pill (md by default)', () => {
    render(<Badge data-testid="badge">gen 0</Badge>);
    const el = screen.getByTestId('badge');
    expect(el).toHaveClass('rounded-control', 'bg-inset', 'px-3', 'py-1', 'text-sm');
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

  it('has only the colours of its tone', () => {
    render(<Badge tone="amber">1M+</Badge>);
    const el = screen.getByText('1M+');
    expect(el).toHaveClass('bg-amber-300/15', 'text-amber-200');
    expect(el).not.toHaveClass('bg-inset');
    expect(el).not.toHaveClass('text-muted');
  });
});

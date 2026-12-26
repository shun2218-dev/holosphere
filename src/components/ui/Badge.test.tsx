import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { Badge } from './Badge';

describe('Badge', () => {
  it('renders its children in a small label, and merges className', () => {
    render(
      <Badge tone="rose" className="extra">
        3周年
      </Badge>,
    );
    expect(screen.getByText('3周年')).toHaveClass('px-2', 'py-0.5', 'text-xs', 'extra');
  });

  it('has only the colours of its tone', () => {
    render(<Badge tone="amber">1M+</Badge>);
    const el = screen.getByText('1M+');
    expect(el).toHaveClass('bg-amber-300/15', 'text-amber-200');
    expect(el).not.toHaveClass('bg-rose-300/15');
    expect(el).not.toHaveClass('text-rose-200');
  });
});

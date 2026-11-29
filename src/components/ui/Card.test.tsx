import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { Card } from './Card';

describe('Card', () => {
  it('renders a div with the shared surface classes by default', () => {
    render(<Card data-testid="card">body</Card>);
    const el = screen.getByTestId('card');
    expect(el.tagName).toBe('DIV');
    expect(el).toHaveClass('rounded-2xl', 'border', 'border-line', 'bg-surface');
    expect(el).toHaveTextContent('body');
  });

  it('honors the `as` prop', () => {
    render(
      <Card as="article" data-testid="card">
        x
      </Card>,
    );
    expect(screen.getByTestId('card').tagName).toBe('ARTICLE');
  });

  it('applies the padding variant and merges a custom className', () => {
    render(
      <Card padding="sm" className="custom" data-testid="card">
        x
      </Card>,
    );
    const el = screen.getByTestId('card');
    expect(el).toHaveClass('p-6', 'custom');
  });
});

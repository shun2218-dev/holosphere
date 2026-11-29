import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { Logo } from './Logo';

describe('Logo', () => {
  it('renders the wordmark as one piece of text', () => {
    render(<Logo />);
    expect(screen.getByText('HoloSphere')).toBeInTheDocument();
  });

  it('merges classes and forwards data attributes', () => {
    render(<Logo className="text-3xl" data-testid="brand" />);
    expect(screen.getByTestId('brand')).toHaveClass('text-3xl', 'text-ink');
  });
});

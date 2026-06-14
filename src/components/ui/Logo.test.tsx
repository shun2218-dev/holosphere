import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { Logo } from './Logo';

describe('Logo', () => {
  it('renders the two-tone wordmark by default', () => {
    render(<Logo />);
    // The wordmark is split across spans for the two-tone color treatment.
    expect(screen.getByText('Holo')).toBeInTheDocument();
    expect(screen.getByText('Sphere')).toBeInTheDocument();
  });

  it('hides the mark from assistive tech when the wordmark is shown', () => {
    const { container } = render(<Logo />);
    const svg = container.querySelector('svg');
    expect(svg).toHaveAttribute('aria-hidden', 'true');
    expect(svg).not.toHaveAttribute('role', 'img');
  });

  it('exposes the mark as a labelled image when the wordmark is hidden', () => {
    render(<Logo showWordmark={false} />);
    expect(screen.getByRole('img', { name: 'HoloSphere' })).toBeInTheDocument();
  });

  it('uses a custom title as the mark-only accessible name', () => {
    render(<Logo showWordmark={false} title="HoloSphere home" />);
    expect(screen.getByRole('img', { name: 'HoloSphere home' })).toBeInTheDocument();
  });

  it('forwards data attributes to the wrapper', () => {
    render(<Logo data-testid="brand" />);
    expect(screen.getByTestId('brand')).toBeInTheDocument();
  });
});

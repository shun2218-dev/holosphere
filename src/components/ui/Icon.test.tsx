import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { ICON_NAMES, Icon } from './Icon';

describe('Icon', () => {
  it('renders the requested glyph as a currentColor svg', () => {
    render(<Icon name="trophy" />);
    const svg = screen.getByTestId('icon-trophy');
    expect(svg.tagName.toLowerCase()).toBe('svg');
    expect(svg).toHaveAttribute('stroke', 'currentColor');
    expect(svg).toHaveAttribute('viewBox', '0 0 24 24');
  });

  it('is decorative (aria-hidden, no role) by default', () => {
    render(<Icon name="star" />);
    const svg = screen.getByTestId('icon-star');
    expect(svg).toHaveAttribute('aria-hidden', 'true');
    expect(svg).not.toHaveAttribute('role');
    expect(svg.querySelector('title')).toBeNull();
  });

  it('becomes an accessible image when given a title', () => {
    render(<Icon name="heart" title="Loved" />);
    const svg = screen.getByTestId('icon-heart');
    expect(svg).toHaveAttribute('role', 'img');
    expect(svg).toHaveAttribute('aria-label', 'Loved');
    expect(svg).not.toHaveAttribute('aria-hidden');
    expect(svg.querySelector('title')).toHaveTextContent('Loved');
  });

  it('merges a className over the inline-size default', () => {
    render(<Icon name="gem" className="h-8 w-8" />);
    const svg = screen.getByTestId('icon-gem');
    expect(svg).toHaveClass('h-8', 'w-8', 'inline-block');
  });

  it('every registered name renders without throwing', () => {
    for (const name of ICON_NAMES) {
      render(<Icon name={name} />);
      expect(screen.getByTestId(`icon-${name}`)).toBeInTheDocument();
    }
    expect(ICON_NAMES.length).toBeGreaterThan(0);
  });
});

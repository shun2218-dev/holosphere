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
    render(<Icon name="trophy" />);
    const svg = screen.getByTestId('icon-trophy');
    expect(svg).toHaveAttribute('aria-hidden', 'true');
    expect(svg).not.toHaveAttribute('role');
    expect(svg.querySelector('title')).toBeNull();
  });

  it('becomes an accessible image when given a title', () => {
    render(<Icon name="cake" title="Loved" />);
    const svg = screen.getByTestId('icon-cake');
    expect(svg).toHaveAttribute('role', 'img');
    expect(svg).toHaveAttribute('aria-label', 'Loved');
    expect(svg).not.toHaveAttribute('aria-hidden');
    expect(svg.querySelector('title')).toHaveTextContent('Loved');
  });

  it('defaults to the 1em inline box', () => {
    render(<Icon name="check" />);
    expect(screen.getByTestId('icon-check')).toHaveClass('h-[1em]', 'w-[1em]', 'inline-block');
  });

  it('emits exactly one height utility per size, so nothing can shadow it', () => {
    // The #233 bug shape: the default `h-[1em]` and a caller's `h-6` both landed in
    // the class attribute and the stylesheet order silently picked the default.
    // Asserting the *count* — not just presence — is what catches a regression;
    // `toHaveClass('h-6')` passed happily while the icon rendered at 1em.
    for (const size of ['text', 'xs', 'sm', 'md', 'lg', 'xl'] as const) {
      const { unmount } = render(<Icon name="check" size={size} />);
      const classes = screen.getByTestId('icon-check').getAttribute('class')?.split(/\s+/) ?? [];
      expect(classes.filter((c) => /^h-/.test(c))).toHaveLength(1);
      expect(classes.filter((c) => /^w-/.test(c))).toHaveLength(1);
      unmount();
    }
  });

  it('keeps a non-size className alongside the size class', () => {
    render(<Icon name="check" size="lg" className="opacity-70" />);
    const svg = screen.getByTestId('icon-check');
    expect(svg).toHaveClass('h-6', 'w-6', 'opacity-70', 'inline-block');
  });

  it('every registered name renders without throwing', () => {
    for (const name of ICON_NAMES) {
      render(<Icon name={name} />);
      expect(screen.getByTestId(`icon-${name}`)).toBeInTheDocument();
    }
    expect(ICON_NAMES.length).toBeGreaterThan(0);
  });
});

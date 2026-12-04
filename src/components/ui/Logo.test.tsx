import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { MARK_BARS, MARK_COLOR } from '@/brand/mark';

import { Logo, LogoMark } from './Logo';

describe('Logo', () => {
  it('reads as one word, HoloSphere', () => {
    render(<Logo data-testid="brand" />);
    expect(screen.getByTestId('brand')).toHaveTextContent(/^HoloSphere$/);
  });

  it('sets Holo light and Sphere medium', () => {
    render(<Logo />);
    expect(screen.getByText('Holo')).toHaveClass('font-light');
    expect(screen.getByText('Sphere')).toHaveClass('font-medium');
  });

  it('draws the mark, hidden from screen readers', () => {
    const { container } = render(<Logo />);
    const svg = container.querySelector('svg');
    expect(svg).toHaveAttribute('aria-hidden', 'true');
    expect(svg?.querySelectorAll('rect')).toHaveLength(MARK_BARS.length);
  });

  it('hides the wordmark visually under 360px only when asked, keeping it for screen readers', () => {
    const { container, rerender } = render(<Logo />);
    expect(container.querySelector('[data-wordmark]')).not.toHaveClass('max-[359px]:sr-only');
    rerender(<Logo markOnlyWhenNarrow />);
    expect(container.querySelector('[data-wordmark]')).toHaveClass('max-[359px]:sr-only');
  });

  it('merges classes and forwards data attributes', () => {
    render(<Logo className="text-3xl" data-testid="brand" />);
    expect(screen.getByTestId('brand')).toHaveClass('text-3xl', 'text-ink');
  });
});

describe('LogoMark', () => {
  it('keeps the brand colour, not the talent accent', () => {
    const { container } = render(<LogoMark />);
    for (const rect of container.querySelectorAll('rect')) {
      expect(rect).toHaveAttribute('fill', MARK_COLOR);
    }
  });

  it('only one bar pokes out above the others', () => {
    const tops = MARK_BARS.map((bar) => bar.y);
    const highest = Math.min(...tops);
    expect(tops.filter((top) => top === highest)).toHaveLength(1);
    expect(tops.indexOf(highest)).toBe(MARK_BARS.length - 3);
  });
});

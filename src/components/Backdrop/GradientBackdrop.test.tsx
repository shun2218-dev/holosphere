import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { GROUP_OUTLINE } from '@/domain/tag/category-trends';
import { contrastRatio } from '@/domain/talent/talent-theme';

import { GRADIENT_COLORS, GradientBackdrop } from './GradientBackdrop';

describe('GradientBackdrop', () => {
  it('is hidden from screen readers', () => {
    render(<GradientBackdrop />);
    expect(screen.getByTestId('gradient-backdrop')).toHaveAttribute('aria-hidden', 'true');
  });

  it.each(GRADIENT_COLORS)('keeps text and outlines clear on %s', (color) => {
    for (const text of ['#ffffff', '#c3cde2', '#8fe3ff']) {
      expect(contrastRatio(text, color), text).toBeGreaterThanOrEqual(4.5);
    }
    // With few tags, the chart's legend is on the gradient.
    expect(contrastRatio(GROUP_OUTLINE, color)).toBeGreaterThanOrEqual(3);
  });
});

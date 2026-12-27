import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { TalentDirectoryFilter } from '@/domain/talent/talent-directory';

import { TalentDirectoryFilters } from './TalentDirectoryFilters';

const COUNTS = { JP: 45, EN: 20, ID: 9 };

const renderFilters = (filter: TalentDirectoryFilter = {}) =>
  render(<TalentDirectoryFilters lang="en" filter={filter} counts={COUNTS} />);

describe('<TalentDirectoryFilters />', () => {
  it('marks "All" current and offers no clear-all when nothing is filtered', () => {
    renderFilters();
    expect(screen.getByTestId('talent-branch-all')).toHaveAttribute('aria-current', 'true');
    expect(screen.queryByTestId('talent-clear-filters')).toBeNull();
  });

  it('sums the branch counts into the "All" chip', () => {
    renderFilters();
    expect(screen.getByTestId('talent-branch-all')).toHaveTextContent('All 74');
  });

  it('toggles: the active chip links back to the unfiltered view', () => {
    renderFilters({ branch: 'EN' });
    const chip = screen.getByTestId('talent-branch-EN');
    expect(chip).toHaveAttribute('aria-current', 'true');
    expect(chip).toHaveAttribute('href', '/en/talents');
    expect(screen.getByTestId('talent-branch-JP')).toHaveAttribute('href', '/en/talents?branch=jp');
  });

  it('preserves the query when switching branches', () => {
    renderFilters({ q: 'fubu' });
    expect(screen.getByTestId('talent-branch-JP')).toHaveAttribute(
      'href',
      '/en/talents?q=fubu&branch=jp',
    );
  });

  it('carries the branch as a hidden input so searching does not clear it', () => {
    const { container } = renderFilters({ q: 'fubu', branch: 'JP' });
    expect(screen.getByTestId('talent-search-input')).toHaveValue('fubu');
    expect(container.querySelector('input[type="hidden"][name="branch"]')).toHaveValue('jp');
    // `q` is the form's own field — it must not be duplicated as a hidden input.
    expect(container.querySelector('input[type="hidden"][name="q"]')).toBeNull();
  });

  it('has one × in the box, and only with a search (#525)', () => {
    const { unmount } = renderFilters({ q: 'fubu' });
    expect(screen.getByRole('button', { name: 'Clear the text' })).toBeInTheDocument();
    unmount();
    renderFilters();
    expect(screen.queryByRole('button', { name: 'Clear the text' })).toBeNull();
  });

  it('does not convey selection by color alone', () => {
    renderFilters({ branch: 'JP' });
    const chip = screen.getByTestId('talent-branch-JP');
    expect(chip).toHaveAttribute('aria-current', 'true');
    // Underlined too, and an sr-only hint.
    expect(chip).toHaveClass('underline');
    expect(screen.getByTestId('talent-branch-EN')).not.toHaveClass('underline');
    expect(chip).toHaveTextContent(/Selected/);
  });

  it('offers clear-all only with a search: otherwise "All" does the same', () => {
    const { unmount } = renderFilters({ q: 'fubu', branch: 'JP' });
    expect(screen.getByTestId('talent-clear-filters')).toHaveAttribute('href', '/en/talents');
    unmount();
    renderFilters({ branch: 'JP' });
    expect(screen.queryByTestId('talent-clear-filters')).toBeNull();
    expect(screen.getByTestId('talent-branch-all')).toHaveAttribute('href', '/en/talents');
  });

  describe('when only graduated or ended talents match (#429)', () => {
    const ZERO = { JP: 0, EN: 0, ID: 0 };
    const renderOnlyEnded = (onlyEnded: number) =>
      render(
        <TalentDirectoryFilters
          lang="en"
          filter={{ q: 'aqua' }}
          counts={ZERO}
          onlyEnded={onlyEnded}
        />,
      );

    it('says so, in the singular for one person', () => {
      renderOnlyEnded(1);
      expect(screen.getByTestId('talent-only-ended')).toHaveTextContent(
        'No active talents match. 1 in Graduated or no longer active',
      );
    });

    it('in the plural, with the number formatted, for more', () => {
      renderOnlyEnded(1234);
      expect(screen.getByTestId('talent-only-ended')).toHaveTextContent(
        'No active talents match. 1,234 in Graduated or no longer active',
      );
    });

    it('says nothing otherwise', () => {
      renderOnlyEnded(0);
      expect(screen.queryByTestId('talent-only-ended')).toBeNull();
      renderFilters();
      expect(screen.queryByTestId('talent-only-ended')).toBeNull();
    });
  });
});

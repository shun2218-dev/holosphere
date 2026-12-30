import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { PageHeader } from './PageHeader';

describe('PageHeader', () => {
  it('has the title as the only level-1 heading', () => {
    render(<PageHeader title="hololive JP" />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('hololive JP');
  });

  it('shows the line under the title only when there is one', () => {
    const { container, rerender } = render(<PageHeader title="Tags" intro="Lead copy" />);
    expect(screen.getByText('Lead copy')).toBeInTheDocument();
    rerender(<PageHeader title="Tags" />);
    expect(container.querySelector('p')).toBeNull();
  });

  it('stays bright while a view loads, only when it has the switch', () => {
    const { rerender } = render(<PageHeader title="ライブ" views={<nav />} />);
    expect(screen.getByTestId('page-header')).toHaveAttribute('data-nav-keep');
    rerender(<PageHeader title="タグ" />);
    expect(screen.getByTestId('page-header')).not.toHaveAttribute('data-nav-keep');
  });
});

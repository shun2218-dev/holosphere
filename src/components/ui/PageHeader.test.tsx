import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { PageCount, PageHeader } from './PageHeader';

describe('PageHeader', () => {
  it('has the title as the only level-1 heading, without the count in its name', () => {
    render(<PageHeader title="楽曲" count={<PageCount label="2,380本" />} />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('楽曲');
    expect(screen.getByTestId('page-count')).toHaveTextContent('2,380本');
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

describe('PageCount', () => {
  it('reads out the whole label where a phone shows only the number', () => {
    render(<PageCount label="2,380 videos" phoneLabel="2,380" />);
    expect(screen.getByText('2,380')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByText('2,380 videos')).not.toHaveAttribute('aria-hidden');
  });
});

import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { PageHeader } from './PageHeader';

describe('PageHeader', () => {
  it('renders the title as the level-1 heading', () => {
    render(<PageHeader title="Analytics" />);
    expect(screen.getByRole('heading', { level: 1, name: 'Analytics' })).toBeInTheDocument();
  });

  it('renders the intro paragraph when provided', () => {
    render(<PageHeader title="Title" intro="Lead copy" />);
    expect(screen.getByText('Lead copy')).toBeInTheDocument();
  });

  it('omits the intro paragraph when absent', () => {
    const { container } = render(<PageHeader title="Title" />);
    expect(container.querySelector('p')).toBeNull();
  });
});

import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { DashboardCard } from './DashboardCard';

describe('DashboardCard', () => {
  it('renders the heading, sub-line, and body inside an article', () => {
    render(
      <DashboardCard heading="Activity" sub="When streams go live">
        <p>chart</p>
      </DashboardCard>,
    );
    expect(screen.getByRole('heading', { level: 2, name: 'Activity' })).toBeInTheDocument();
    expect(screen.getByText('When streams go live')).toBeInTheDocument();
    expect(screen.getByText('chart')).toBeInTheDocument();
    // The article surface is the heading's nearest section-like ancestor.
    expect(screen.getByRole('article')).toBeInTheDocument();
  });

  it('renders the ⓘ tooltip trigger only when a tooltip is provided', () => {
    const { rerender } = render(<DashboardCard heading="No tip">body</DashboardCard>);
    expect(screen.queryByRole('button', { name: 'About activity' })).toBeNull();

    rerender(
      <DashboardCard heading="With tip" tooltip={{ label: 'About activity', children: 'details' }}>
        body
      </DashboardCard>,
    );
    expect(screen.getByRole('button', { name: 'About activity' })).toBeInTheDocument();
  });
});

describe('<DashboardCard /> test id', () => {
  it('forwards data-testid to the article', () => {
    render(<DashboardCard heading="H" data-testid="board" />);
    expect(screen.getByTestId('board').tagName).toBe('ARTICLE');
  });

  it('renders no data-testid when none is given', () => {
    render(<DashboardCard heading="H" />);
    expect(screen.getByRole('article')).not.toHaveAttribute('data-testid');
  });
});

import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { NavLinks } from './NavLinks';

const labels = { orbit: 'Orbit', analytics: 'Analytics' };

describe('NavLinks', () => {
  it('marks Orbit active only on the exact home path', () => {
    render(<NavLinks lang="en" labels={labels} pathname="/en" withTestIds />);
    expect(screen.getByTestId('nav-orbit')).toHaveAttribute('aria-current', 'page');
    expect(screen.getByTestId('nav-analytics')).not.toHaveAttribute('aria-current');
  });

  it('marks Analytics active on any nested analytics path', () => {
    render(<NavLinks lang="en" labels={labels} pathname="/en/analytics/fubuki" withTestIds />);
    expect(screen.getByTestId('nav-analytics')).toHaveAttribute('aria-current', 'page');
    expect(screen.getByTestId('nav-orbit')).not.toHaveAttribute('aria-current');
  });

  it('builds locale-prefixed hrefs', () => {
    render(<NavLinks lang="ja" labels={labels} pathname="/ja" withTestIds />);
    expect(screen.getByTestId('nav-orbit')).toHaveAttribute('href', '/ja');
    expect(screen.getByTestId('nav-analytics')).toHaveAttribute('href', '/ja/analytics');
  });

  it('omits test ids unless withTestIds is set, keeping ids unique across instances', () => {
    render(<NavLinks lang="en" labels={labels} pathname="/en" orientation="vertical" />);
    expect(screen.queryByTestId('nav-orbit')).toBeNull();
    expect(screen.getByRole('link', { name: 'Orbit' })).toHaveAttribute('href', '/en');
  });
});

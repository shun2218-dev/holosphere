import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { NavLinks } from './NavLinks';

const labels = { orbit: 'Orbit', talents: 'Talents', music: 'Music', analytics: 'Analytics' };

describe('NavLinks', () => {
  it('renders the primary links in Talents → Music → Analytics → Orbit order', () => {
    render(<NavLinks lang="en" labels={labels} pathname="/en" withTestIds />);
    const links = screen.getAllByRole('link');
    expect(links.map((link) => link.textContent)).toEqual([
      'Talents',
      'Music',
      'Analytics',
      'Orbit',
    ]);
  });

  it('marks nothing active on the home hub — no nav link points at it', () => {
    render(<NavLinks lang="en" labels={labels} pathname="/en" withTestIds />);
    for (const id of ['orbit', 'talents', 'music', 'analytics']) {
      expect(screen.getByTestId(`nav-${id}`)).not.toHaveAttribute('aria-current');
    }
  });

  it('marks Orbit active on its own section', () => {
    render(<NavLinks lang="en" labels={labels} pathname="/en/orbit" withTestIds />);
    expect(screen.getByTestId('nav-orbit')).toHaveAttribute('aria-current', 'page');
    expect(screen.getByTestId('nav-talents')).not.toHaveAttribute('aria-current');
  });

  it('marks Talents active on the directory and on a talent detail path', () => {
    const { unmount } = render(
      <NavLinks lang="en" labels={labels} pathname="/en/talents" withTestIds />,
    );
    expect(screen.getByTestId('nav-talents')).toHaveAttribute('aria-current', 'page');
    unmount();

    render(<NavLinks lang="en" labels={labels} pathname="/en/talents/fubuki" withTestIds />);
    expect(screen.getByTestId('nav-talents')).toHaveAttribute('aria-current', 'page');
    expect(screen.getByTestId('nav-analytics')).not.toHaveAttribute('aria-current');
  });

  it('marks Music active on any nested music path (catalog, song hubs, …)', () => {
    render(
      <NavLinks
        lang="en"
        labels={labels}
        pathname="/en/music/songs/%E3%83%95%E3%82%A9%E3%83%8B%E3%82%A4"
        withTestIds
      />,
    );
    expect(screen.getByTestId('nav-music')).toHaveAttribute('aria-current', 'page');
    expect(screen.getByTestId('nav-orbit')).not.toHaveAttribute('aria-current');
    expect(screen.getByTestId('nav-analytics')).not.toHaveAttribute('aria-current');
  });

  it('marks Music active on the catalog itself, including with a query-driven path', () => {
    render(<NavLinks lang="ja" labels={labels} pathname="/ja/music" withTestIds />);
    expect(screen.getByTestId('nav-music')).toHaveAttribute('aria-current', 'page');
  });

  it('marks Analytics active on the dashboard', () => {
    render(<NavLinks lang="en" labels={labels} pathname="/en/analytics" withTestIds />);
    expect(screen.getByTestId('nav-analytics')).toHaveAttribute('aria-current', 'page');
    expect(screen.getByTestId('nav-orbit')).not.toHaveAttribute('aria-current');
    expect(screen.getByTestId('nav-talents')).not.toHaveAttribute('aria-current');
    expect(screen.getByTestId('nav-music')).not.toHaveAttribute('aria-current');
  });

  it('builds locale-prefixed hrefs', () => {
    render(<NavLinks lang="ja" labels={labels} pathname="/ja" withTestIds />);
    expect(screen.getByTestId('nav-orbit')).toHaveAttribute('href', '/ja/orbit');
    expect(screen.getByTestId('nav-talents')).toHaveAttribute('href', '/ja/talents');
    expect(screen.getByTestId('nav-music')).toHaveAttribute('href', '/ja/music');
    expect(screen.getByTestId('nav-analytics')).toHaveAttribute('href', '/ja/analytics');
  });

  it('omits test ids unless withTestIds is set, keeping ids unique across instances', () => {
    render(<NavLinks lang="en" labels={labels} pathname="/en" orientation="vertical" />);
    expect(screen.queryByTestId('nav-orbit')).toBeNull();
    expect(screen.getByRole('link', { name: 'Music' })).toHaveAttribute('href', '/en/music');
  });
});

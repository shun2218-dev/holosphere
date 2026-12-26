import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { NavLinks } from './NavLinks';

const labels = { talents: 'Talents', music: 'Music', lives: 'Lives', tags: 'Tags' };

describe('NavLinks', () => {
  it('renders one link per object collection, in Music → Talents → Lives → Tags order', () => {
    render(<NavLinks lang="en" labels={labels} pathname="/en" withTestIds />);
    const links = screen.getAllByRole('link');
    expect(links.map((link) => link.textContent)).toEqual(['Music', 'Talents', 'Lives', 'Tags']);
  });

  it('marks nothing active on the home hub — no nav link points at it', () => {
    render(<NavLinks lang="en" labels={labels} pathname="/en" withTestIds />);
    for (const id of ['talents', 'music', 'tags']) {
      expect(screen.getByTestId(`nav-${id}`)).not.toHaveAttribute('aria-current');
    }
  });

  it('marks Tags active on its own section', () => {
    render(<NavLinks lang="en" labels={labels} pathname="/en/tags" withTestIds />);
    expect(screen.getByTestId('nav-tags')).toHaveAttribute('aria-current', 'page');
    expect(screen.getByTestId('nav-talents')).not.toHaveAttribute('aria-current');
  });

  it('keeps Talents active across its presentations — ?view= is not a section', () => {
    render(<NavLinks lang="en" labels={labels} pathname="/en/talents" withTestIds />);
    expect(screen.getByTestId('nav-talents')).toHaveAttribute('aria-current', 'page');
  });

  it('marks Talents active on the directory and on a talent detail path', () => {
    const { unmount } = render(
      <NavLinks lang="en" labels={labels} pathname="/en/talents" withTestIds />,
    );
    expect(screen.getByTestId('nav-talents')).toHaveAttribute('aria-current', 'page');
    unmount();

    render(<NavLinks lang="en" labels={labels} pathname="/en/talents/fubuki" withTestIds />);
    expect(screen.getByTestId('nav-talents')).toHaveAttribute('aria-current', 'page');
    expect(screen.getByTestId('nav-tags')).not.toHaveAttribute('aria-current');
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
    expect(screen.getByTestId('nav-tags')).not.toHaveAttribute('aria-current');
  });

  it('marks Music active on the catalog itself, including with a query-driven path', () => {
    render(<NavLinks lang="ja" labels={labels} pathname="/ja/music" withTestIds />);
    expect(screen.getByTestId('nav-music')).toHaveAttribute('aria-current', 'page');
  });

  it('marks Tags active on the tag overview and on a single tag', () => {
    const { unmount } = render(
      <NavLinks lang="en" labels={labels} pathname="/en/tags" withTestIds />,
    );
    expect(screen.getByTestId('nav-tags')).toHaveAttribute('aria-current', 'page');
    unmount();

    render(<NavLinks lang="en" labels={labels} pathname="/en/tags/minecraft" withTestIds />);
    expect(screen.getByTestId('nav-tags')).toHaveAttribute('aria-current', 'page');
    expect(screen.getByTestId('nav-music')).not.toHaveAttribute('aria-current');
  });

  it('renders only the requested links, keeping their order', () => {
    render(<NavLinks lang="en" labels={labels} pathname="/en" only={['talents', 'music']} />);
    expect(screen.getAllByRole('link').map((link) => link.textContent)).toEqual([
      'Music',
      'Talents',
    ]);
  });

  it('builds locale-prefixed hrefs', () => {
    render(<NavLinks lang="ja" labels={labels} pathname="/ja" withTestIds />);
    expect(screen.getByTestId('nav-talents')).toHaveAttribute('href', '/ja/talents');
    expect(screen.getByTestId('nav-tags')).toHaveAttribute('href', '/ja/tags');
    expect(screen.getByTestId('nav-music')).toHaveAttribute('href', '/ja/music');
  });

  it('omits test ids unless withTestIds is set, keeping ids unique across instances', () => {
    render(<NavLinks lang="en" labels={labels} pathname="/en" />);
    expect(screen.queryByTestId('nav-orbit')).toBeNull();
    expect(screen.getByRole('link', { name: 'Music' })).toHaveAttribute('href', '/en/music');
  });
});

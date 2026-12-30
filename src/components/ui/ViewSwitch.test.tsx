import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { ViewSwitch, ViewSwitchFallback } from './ViewSwitch';

const WORDS = [
  { id: 'videos', label: '動画', href: '/ja/music' },
  { id: 'songs', label: '曲の一覧', href: '/ja/music/songs' },
];

describe('ViewSwitch', () => {
  it('is a named nav of links, with only the view shown marked', () => {
    render(<ViewSwitch views={WORDS} active="songs" label="表示" testId="music-view" />);
    expect(screen.getByRole('navigation', { name: '表示' })).toBeInTheDocument();
    const [videos, songs] = screen.getAllByRole('link');
    expect(videos).toHaveAttribute('href', '/ja/music');
    expect(videos).not.toHaveAttribute('aria-current');
    expect(songs).toHaveAttribute('aria-current', 'true');
    expect(screen.getByTestId('music-view-songs')).toBe(songs);
  });

  it('names an icon, and doesn’t name words twice', () => {
    render(
      <ViewSwitch
        views={[{ id: 'list', label: '一覧', icon: 'list', href: '/ja/lives' }, WORDS[0]]}
        active="list"
        label="表示"
        testId="view"
      />,
    );
    const icon = screen.getByRole('link', { name: '一覧' });
    expect(icon).toHaveAttribute('title', '一覧');
    expect(icon.querySelector('svg')).not.toBeNull();
    expect(screen.getByRole('link', { name: '動画' })).not.toHaveAttribute('aria-label');
  });

  it('has a fallback without links, hidden from screen readers', () => {
    const { container } = render(<ViewSwitchFallback views={WORDS} />);
    expect(container.querySelector('a')).toBeNull();
    expect(container.firstElementChild).toHaveAttribute('aria-hidden', 'true');
    expect(container).toHaveTextContent('動画曲の一覧');
  });
});

import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { Breadcrumb } from './Breadcrumb';

const CRUMBS = [
  { name: 'ホーム', path: '/ja' },
  { name: '歌', path: '/ja/music' },
  { name: '曲の一覧', path: '/ja/music/songs' },
  { name: 'アイドル', path: '/ja/music/songs/アイドル' },
];

describe('<Breadcrumb />', () => {
  it('links every step above the page, from home down', () => {
    render(<Breadcrumb crumbs={CRUMBS} navLabel="パンくずリスト" />);
    const nav = screen.getByRole('navigation', { name: 'パンくずリスト' });
    expect(
      within(nav)
        .getAllByRole('link')
        .map((link) => [link.textContent, link.getAttribute('href')]),
    ).toEqual([
      ['ホーム', '/ja'],
      ['歌', '/ja/music'],
      ['曲の一覧', '/ja/music/songs'],
    ]);
  });

  it('ends with the page itself, which is not a link', () => {
    render(<Breadcrumb crumbs={CRUMBS} navLabel="パンくずリスト" />);
    const current = screen.getByText('アイドル');
    expect(current).toHaveAttribute('aria-current', 'page');
    expect(current.closest('a')).toBeNull();
    expect(screen.getAllByRole('listitem')).toHaveLength(4);
  });
});

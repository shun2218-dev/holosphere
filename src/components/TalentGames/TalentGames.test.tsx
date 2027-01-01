import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { tagPath } from '@/domain/tag/tag-url';
import type { TalentGameList } from '@/domain/talent/talent-games';
import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';

import { TalentGames } from './TalentGames';

// See `RecentVideos.test.tsx`: the jsdom project doesn't load next.config.
vi.mock('next/image', () => ({
  __esModule: true,
  default: ({ src, alt }: { src: string; alt: string }) => (
    // biome-ignore lint/performance/noImgElement: test stub for next/image
    <img src={src} alt={alt} />
  ),
}));

const GAMES: TalentGameList = {
  top: [
    {
      tag: 'Minecraft',
      count: 1327,
      video: {
        id: 'mc',
        title: '人狼するぞ',
        startedAt: '2026-09-16T12:00:00.000Z',
        durationMin: 190,
      },
    },
    {
      tag: 'テトリス99',
      count: 1,
      video: {
        id: 'tetris',
        title: '1位とる',
        startedAt: '2027-01-01T12:00:00.000Z',
        durationMin: 0,
      },
    },
  ],
  others: [
    { tag: 'RUST', count: 33 },
    { tag: 'ELDEN RING', count: 1 },
  ],
};

const renderGames = (games: TalentGameList, locale: 'ja' | 'en' = 'ja') =>
  render(
    <TalentGames
      headingId="games-heading"
      labels={(locale === 'ja' ? ja : en).talent.games}
      locale={locale}
      today="2027-01-02"
      games={games}
    />,
  );

describe('<TalentGames />', () => {
  it('links the name and count to the tag page, and the title to the video in a new tab', () => {
    renderGames(GAMES);
    expect(screen.getByRole('heading', { level: 2, name: 'よく遊ぶゲーム' })).toHaveAttribute(
      'id',
      'games-heading',
    );
    expect(screen.getByRole('link', { name: /^Minecraft\s*1,327本$/ })).toHaveAttribute(
      'href',
      tagPath('ja', 'Minecraft'),
    );
    const video = screen.getByRole('link', { name: /^人狼するぞ\s*2026年9月16日・3時間10分$/ });
    expect(video).toHaveAttribute('href', 'https://www.youtube.com/watch?v=mc');
    expect(video).toHaveAttribute('target', '_blank');
    expect(video).toHaveAttribute('rel', expect.stringContaining('noopener'));
  });

  it('leaves out this year and an unknown length', () => {
    renderGames(GAMES);
    expect(screen.getByTestId('game-video-tetris')).toHaveTextContent(/^1位とる\s*1月1日$/);
  });

  it('lists the other games by name, in the order given', () => {
    renderGames(GAMES);
    const others = screen.getByRole('list', { name: 'ほかのゲーム' });
    expect(
      within(others)
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual(['RUST 33本', 'ELDEN RING 1本']);
  });

  it('has no list of other games when there are none', () => {
    renderGames({ ...GAMES, others: [] });
    expect(screen.queryByText('ほかのゲーム')).toBeNull();
    expect(screen.queryByTestId('other-games')).toBeNull();
  });

  it('doesn’t say "other" when no game has a stream to show', () => {
    renderGames({ ...GAMES, top: [] });
    expect(screen.queryByText('ほかのゲーム')).toBeNull();
    expect(screen.getByRole('list', { name: 'よく遊ぶゲーム' })).toBeInTheDocument();
    expect(screen.queryByTestId('talent-games-empty')).toBeNull();
  });

  it('says it in English, with one video in the singular', () => {
    renderGames(GAMES, 'en');
    expect(screen.getByText('1,327 videos')).toBeInTheDocument();
    expect(screen.getAllByText('1 video')).toHaveLength(2);
    expect(screen.getByTestId('game-video-mc')).toHaveTextContent(/Sep 16, 2026 · 3h 10m$/);
  });

  it('says so when there are no games (#529)', () => {
    renderGames({ top: [], others: [] });
    expect(screen.getByTestId('talent-games-empty')).toHaveTextContent(
      'ゲームの配信はまだありません。',
    );
    expect(screen.queryByRole('list')).toBeNull();
  });
});

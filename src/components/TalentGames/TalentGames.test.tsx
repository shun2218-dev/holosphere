import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { tagPath } from '@/domain/tag/tag-url';
import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';

import { TalentGames } from './TalentGames';

describe('<TalentGames />', () => {
  it('links each game to its tag page, most first, with its count', () => {
    render(
      <TalentGames
        headingId="games-heading"
        labels={ja.talent.games}
        locale="ja"
        games={[
          { tag: 'Minecraft', count: 68 },
          { tag: 'テトリス99', count: 87 },
          { tag: 'Apex Legends', count: 68 },
        ]}
      />,
    );
    const items = screen.getAllByRole('listitem');
    expect(items.map((item) => item.textContent)).toEqual([
      'テトリス9987本',
      'Apex Legends68本',
      'Minecraft68本',
    ]);
    expect(screen.getByRole('link', { name: /^テトリス99\s*87本$/ })).toHaveAttribute(
      'href',
      tagPath('ja', 'テトリス99'),
    );
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent(
      'よく配信するゲームとトピック',
    );
  });

  it('counts one video in the singular in English', () => {
    render(
      <TalentGames
        headingId="h"
        labels={en.talent.games}
        locale="en"
        games={[
          { tag: 'Minecraft', count: 1 },
          { tag: 'Tetris 99', count: 1200 },
        ]}
      />,
    );
    expect(screen.getByText('1 video')).toBeInTheDocument();
    expect(screen.getByText('1,200 videos')).toBeInTheDocument();
  });

  it('says so when there are no games (#529)', () => {
    render(<TalentGames headingId="h" labels={ja.talent.games} locale="ja" games={[]} />);
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent(ja.talent.games.heading);
    expect(screen.getByTestId('talent-games-empty')).toHaveTextContent(ja.talent.games.empty);
  });
});

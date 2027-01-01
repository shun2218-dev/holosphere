import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { songRef } from '@/domain/view/refs';

import { SongRow } from './SongRow';

const ART = { videoId: 'v1', vertical: false };
const PHONY = songRef('phony', 'フォニイ', '/ja/music/songs/phony');

describe('<SongRow />', () => {
  it('shows the song’s printed spelling, not its key, and links to its page', () => {
    render(<SongRow song={PHONY} art={ART} reach="動画12本、9人" />);
    expect(screen.getByRole('link', { name: /^フォニイ\s*動画12本、9人$/ })).toHaveAttribute(
      'href',
      '/ja/music/songs/phony',
    );
    expect(screen.queryByText('phony')).not.toBeInTheDocument();
  });

  it('is plain content when there is no href', () => {
    render(<SongRow song={songRef('phony', 'フォニイ')} art={ART} />);
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(screen.getByTestId('song-row-phony')).toBeInTheDocument();
  });

  it('loads its picture only when it is near', () => {
    const { container } = render(<SongRow song={PHONY} art={ART} />);
    expect(container.querySelector('img')).toHaveAttribute('loading', 'lazy');
  });

  it('shows no place in the order', () => {
    const { container } = render(<SongRow song={PHONY} art={ART} gain="+64万回" />);
    expect(container.textContent).toBe('フォニイ+64万回');
  });
});

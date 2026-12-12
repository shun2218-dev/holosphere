import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { songRef } from '@/domain/view/refs';

import { SongCard } from './SongCard';

describe('<SongCard />', () => {
  it('shows the song’s printed spelling, not its key', () => {
    render(<SongCard song={songRef('phony', 'フォニイ')} versionCount={12} singerCount={9} />);
    expect(screen.getByText('フォニイ')).toBeInTheDocument();
    expect(screen.queryByText('phony')).not.toBeInTheDocument();
  });

  it('states reach as versions and singers', () => {
    render(<SongCard song={songRef('phony', 'フォニイ')} versionCount={12} singerCount={9} />);
    expect(screen.getByText('12 versions · 9 singers')).toBeInTheDocument();
  });

  it('links to the song hub when the ref carries an href', () => {
    render(
      <SongCard
        song={songRef('phony', 'フォニイ', '/ja/music/songs/phony')}
        versionCount={2}
        singerCount={2}
      />,
    );
    expect(screen.getByRole('link')).toHaveAttribute('href', '/ja/music/songs/phony');
  });

  it('renders as plain content when there is no href', () => {
    render(<SongCard song={songRef('phony', 'フォニイ')} versionCount={2} singerCount={2} />);
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(screen.getByTestId('song-card-phony')).toBeInTheDocument();
  });

  it('handles a song only one talent has sung — the boundary of a "cover lineage"', () => {
    render(<SongCard song={songRef('solo', 'Solo Song')} versionCount={1} singerCount={1} />);
    expect(screen.getByText('1 version · 1 singer')).toBeInTheDocument();
  });

  it('uses the singular for one and the plural for zero and two (#362)', () => {
    const { rerender } = render(
      <SongCard song={songRef('a', 'A')} versionCount={2} singerCount={1} />,
    );
    expect(screen.getByText('2 versions · 1 singer')).toBeInTheDocument();
    rerender(<SongCard song={songRef('a', 'A')} versionCount={0} singerCount={0} />);
    expect(screen.getByText('0 versions · 0 singers')).toBeInTheDocument();
  });

  it('carries no view count and no rank — it states reach, not standing', () => {
    const { container } = render(
      <SongCard song={songRef('phony', 'フォニイ')} versionCount={12} singerCount={9} />,
    );
    expect(container.textContent).not.toMatch(/#\d|views/i);
  });
});

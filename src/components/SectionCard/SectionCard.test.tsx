import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { SectionCard } from './SectionCard';

describe('<SectionCard />', () => {
  it('makes the whole card a single link into the section', () => {
    render(
      <SectionCard href="/en/talents" title="Talents" body="Browse the roster." icon="star" />,
    );
    const links = screen.getAllByRole('link');
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveAttribute('href', '/en/talents');
  });

  it('names the link by its section title, not the glyph', () => {
    render(
      <SectionCard href="/en/music" title="Music" body="Covers and originals." icon="music-note" />,
    );
    expect(screen.getByRole('link', { name: /Music/ })).toBeInTheDocument();
  });

  it('renders the body copy', () => {
    render(
      <SectionCard href="/en/music" title="Music" body="Covers and originals." icon="music-note" />,
    );
    expect(screen.getByText('Covers and originals.')).toBeInTheDocument();
  });
});

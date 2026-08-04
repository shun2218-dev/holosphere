import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { TalentCard, type TalentCardData } from './TalentCard';

const TALENT: TalentCardData = {
  id: 'pekora',
  name: 'Usada Pekora',
  generation: 'gen3',
  branch: 'JP',
  debutDate: '2019-07-17',
  color: '#4FC3F7',
};

const renderCard = (talent: TalentCardData = TALENT) =>
  render(
    <TalentCard
      talent={talent}
      href={`/en/talents/${talent.id}`}
      musicHref={`/en/talents/${talent.id}/music`}
    />,
  );

describe('<TalentCard />', () => {
  it('renders the name as the detail link and keeps the music link separate', () => {
    renderCard();
    expect(screen.getByTestId('talent-card-link-pekora')).toHaveAttribute(
      'href',
      '/en/talents/pekora',
    );
    expect(screen.getByTestId('talent-card-music-pekora')).toHaveAttribute(
      'href',
      '/en/talents/pekora/music',
    );
    // Exactly two links — nested anchors would be invalid HTML.
    expect(screen.getAllByRole('link')).toHaveLength(2);
  });

  it('shows the branch and generation labels', () => {
    renderCard();
    expect(screen.getByText('JP')).toBeInTheDocument();
    expect(screen.getByText('Gen 3')).toBeInTheDocument();
  });

  it('renders the debut date as a machine-readable <time>', () => {
    renderCard();
    const time = screen.getByText(/Debuted/).closest('time');
    expect(time).toHaveAttribute('datetime', '2019-07-17');
  });

  it('falls back to the raw string when the debut date is unparseable', () => {
    renderCard({ ...TALENT, debutDate: 'unknown' });
    expect(screen.getByText('Debuted unknown')).toBeInTheDocument();
    expect(screen.queryByText(/Invalid Date/)).toBeNull();
  });

  it('carries no metric — the directory is a finding aid, not a ranking', () => {
    const { container } = renderCard();
    expect(container.textContent).not.toMatch(/\d+\s*(views|streams|min)/i);
  });
});

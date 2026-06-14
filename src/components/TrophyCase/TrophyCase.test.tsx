import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { TalentMilestone } from '@/db/mappers';

import { TrophyCase } from './TrophyCase';

const milestones: TalentMilestone[] = [
  {
    kind: 'most_viewed_stream',
    label: 'Most-viewed stream',
    streamId: 'vid123',
    value: 1_200_000,
    achievedAt: '2024-03-04T11:00:00.000Z',
    computedAt: '2026-06-13T18:00:00.000Z',
  },
  {
    kind: 'nth_game_stream',
    label: '100th Minecraft stream',
    streamId: 'vid456',
    value: 100,
    achievedAt: '2024-01-02T09:00:00.000Z',
    computedAt: '2026-06-13T18:00:00.000Z',
  },
];

describe('<TrophyCase />', () => {
  it('renders an encouraging empty state with no milestones', () => {
    render(<TrophyCase milestones={[]} />);
    expect(screen.getByTestId('trophy-case-empty')).toBeInTheDocument();
    // No fabricated zero or deficit.
    expect(screen.queryByText('0')).not.toBeInTheDocument();
  });

  it('renders a celebratory card per milestone', () => {
    render(<TrophyCase milestones={milestones} />);
    expect(screen.getByText('Most-viewed stream')).toBeInTheDocument();
    expect(screen.getByText('100th Minecraft stream')).toBeInTheDocument();
    expect(screen.getByTestId('trophy-most_viewed_stream')).toBeInTheDocument();
    expect(screen.getByTestId('trophy-nth_game_stream')).toBeInTheDocument();
  });

  it('formats the view count compactly and links to the achieving stream', () => {
    render(<TrophyCase milestones={milestones} />);
    expect(screen.getByText('1.2M views')).toBeInTheDocument();
    const link = screen.getByRole('link', { name: /Most-viewed stream/i });
    expect(link).toHaveAttribute('href', 'https://www.youtube.com/watch?v=vid123');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noreferrer');
  });

  it('renders "—" for a hidden view count, never a fabricated 0', () => {
    render(<TrophyCase milestones={[{ ...milestones[0], value: null }]} />);
    expect(screen.getByText('—')).toBeInTheDocument();
    expect(screen.queryByText('0 views')).not.toBeInTheDocument();
  });

  it('omits the link when the achieving stream is unknown', () => {
    render(<TrophyCase milestones={[{ ...milestones[1], streamId: null }]} />);
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(screen.getByText('100th Minecraft stream')).toBeInTheDocument();
  });

  it('surfaces the "data as of" provenance', () => {
    render(<TrophyCase milestones={milestones} />);
    expect(screen.getByTestId('trophy-case-as-of')).toHaveTextContent(/Data as of/i);
  });

  it('renders a Share button per card only when a talent name is supplied', () => {
    const { rerender } = render(<TrophyCase milestones={milestones} />);
    // No talent name → no share affordance (standalone usage stays minimal).
    expect(screen.queryByTestId('trophy-share-most_viewed_stream')).not.toBeInTheDocument();

    rerender(<TrophyCase milestones={milestones} talentName="Pekora" />);
    expect(screen.getByTestId('trophy-share-most_viewed_stream')).toBeInTheDocument();
    expect(screen.getByTestId('trophy-share-nth_game_stream')).toBeInTheDocument();
    // Accessible name references the milestone it shares.
    expect(screen.getByRole('button', { name: /Share .*Most-viewed stream/i })).toBeInTheDocument();
  });
});

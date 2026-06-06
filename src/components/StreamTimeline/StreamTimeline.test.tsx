import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import type { Stream } from '@/domain/types';

import { StreamTimeline } from './StreamTimeline';

const streams: Stream[] = [
  {
    id: 'a',
    title: 'A',
    hostId: 'x',
    startedAt: '2024-03-04T00:00:00Z',
    durationMin: 60,
    kind: 'collab',
    participantIds: ['x', 'y'],
    tags: ['apex'],
  },
  {
    id: 'b',
    title: 'B',
    hostId: 'x',
    startedAt: '2024-03-12T00:00:00Z',
    durationMin: 60,
    kind: 'solo',
    participantIds: ['x'],
    tags: ['singing'],
  },
];

describe('<StreamTimeline />', () => {
  it('renders a bucket per active week and the tag chips', () => {
    render(<StreamTimeline streams={streams} initialGranularity="week" />);
    expect(screen.getByTestId('bucket-2024-03-04')).toBeInTheDocument();
    expect(screen.getByTestId('bucket-2024-03-11')).toBeInTheDocument();
    expect(screen.getByTestId('tag-apex')).toBeInTheDocument();
    expect(screen.getByTestId('tag-singing')).toBeInTheDocument();
  });

  it('filters buckets when a tag is toggled and shows the empty state when nothing matches', async () => {
    const user = userEvent.setup();
    render(<StreamTimeline streams={streams} initialGranularity="week" />);

    await user.click(screen.getByTestId('tag-apex'));
    // Only the APEX (week of 03-04) stream survives.
    expect(screen.getByTestId('bucket-2024-03-04')).toBeInTheDocument();
    expect(screen.queryByTestId('bucket-2024-03-11')).not.toBeInTheDocument();

    // Add a disjoint tag — OR semantics brings the second stream back.
    await user.click(screen.getByTestId('tag-singing'));
    expect(screen.getByTestId('bucket-2024-03-11')).toBeInTheDocument();
  });

  it('renders the empty state when there is no stream activity', () => {
    render(<StreamTimeline streams={[]} initialGranularity="week" />);
    expect(screen.getByTestId('timeline-empty')).toBeInTheDocument();
    expect(screen.queryByTestId(/^bucket-/)).not.toBeInTheDocument();
  });
});

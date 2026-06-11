import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import type { Stream } from '@/domain/types';

import { ActivityHeatmap } from './ActivityHeatmap';

const make = (id: string, startedAt: string, durationMin = 60): Stream => ({
  id,
  title: id,
  hostId: 'x',
  startedAt,
  durationMin,
  kind: 'solo',
  participantIds: ['x'],
  tags: [],
});

describe('<ActivityHeatmap />', () => {
  it('renders the empty state when there are no streams', () => {
    render(<ActivityHeatmap streams={[]} />);
    expect(screen.getByTestId('heatmap-empty')).toBeInTheDocument();
  });

  it('renders the hovered cell and the per-weekday data table when active', () => {
    // 2024-01-01 is a Monday; 00:00 UTC + 9h = Mon 09:00 JST → weekday 0, hour 9.
    render(<ActivityHeatmap streams={[make('a', '2024-01-01T00:00:00Z')]} />);
    expect(screen.getByTestId('heatmap-cell-0-9')).toBeInTheDocument();
    expect(screen.getByText(/Stream activity by weekday/i)).toBeInTheDocument();
  });

  it('toggles between the stream-count and live-minute metrics', async () => {
    const user = userEvent.setup();
    render(<ActivityHeatmap streams={[make('a', '2024-01-01T00:00:00Z')]} />);
    const minutes = screen.getByTestId('heatmap-metric-minutes');
    expect(minutes).toHaveAttribute('aria-pressed', 'false');
    await user.click(minutes);
    expect(minutes).toHaveAttribute('aria-pressed', 'true');
  });
});

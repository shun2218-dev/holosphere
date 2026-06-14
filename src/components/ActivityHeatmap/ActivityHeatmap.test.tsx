import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { activityHeatmapFromSnapshot } from '@/domain/analytics';
import { buildActivityHeatmap } from '@/domain/heatmap';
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

// The component takes the prebuilt grid (as the pages compute it server-side).
const heatmapOf = (streams: Stream[]) => buildActivityHeatmap(streams);

describe('<ActivityHeatmap />', () => {
  it('renders the empty state when there are no streams', () => {
    render(<ActivityHeatmap heatmap={heatmapOf([])} />);
    expect(screen.getByTestId('heatmap-empty')).toBeInTheDocument();
  });

  it('renders the hovered cell and the per-weekday data table when active', () => {
    // 2024-01-01 is a Monday; 00:00 UTC + 9h = Mon 09:00 JST → weekday 0, hour 9.
    render(<ActivityHeatmap heatmap={heatmapOf([make('a', '2024-01-01T00:00:00Z')])} />);
    expect(screen.getByTestId('heatmap-cell-0-9')).toBeInTheDocument();
    expect(screen.getByText(/Stream activity by weekday/i)).toBeInTheDocument();
  });

  it('toggles between the stream-count and live-minute metrics', async () => {
    const user = userEvent.setup();
    render(<ActivityHeatmap heatmap={heatmapOf([make('a', '2024-01-01T00:00:00Z')])} />);
    const minutes = screen.getByTestId('heatmap-metric-minutes');
    expect(minutes).toHaveAttribute('aria-pressed', 'false');
    await user.click(minutes);
    expect(minutes).toHaveAttribute('aria-pressed', 'true');
  });

  it('hides the live-minutes toggle when fed a counts-only snapshot', () => {
    const grid = Array.from({ length: 7 }, () => new Array<number>(24).fill(0));
    grid[1][9] = 4; // snapshot Monday 09:00
    render(
      <ActivityHeatmap
        heatmap={activityHeatmapFromSnapshot({
          metric: 'stream_activity_volume',
          timeZone: 'Asia/Tokyo',
          dayOfWeekConvention: '0=Sunday … 6=Saturday',
          total: 4,
          byDayOfWeek: [],
          byHour: [],
          grid,
        })}
      />,
    );
    // No minutes data → no metric toggle (and no fabricated "0 minutes").
    expect(screen.queryByTestId('heatmap-metric-minutes')).not.toBeInTheDocument();
    // Counts still render — Monday 09:00 maps to component weekday 0, hour 9.
    expect(screen.getByTestId('heatmap-cell-0-9')).toBeInTheDocument();
  });
});

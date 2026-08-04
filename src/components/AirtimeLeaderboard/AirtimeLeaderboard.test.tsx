import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { buildAirtimeLeaderboard } from '@/domain/leaderboard';
import type { Stream, Talent } from '@/domain/types';

import { AirtimeLeaderboard } from './AirtimeLeaderboard';

const talent = (id: string): Talent => ({
  id,
  name: id,
  generation: 'gen1',
  debutDate: '2020-01-01',
  birthday: null,
  color: '#ffffff',
});

const hosted = (id: string, hostId: string, durationMin: number): Stream => ({
  id,
  title: id,
  hostId,
  startedAt: '2024-01-01T00:00:00Z',
  durationMin,
  kind: 'solo',
  participantIds: [hostId],
  tags: [],
});

// The component takes the prebuilt ranking (as the pages compute it server-side).
const entriesOf = (talents: Talent[], streams: Stream[]) =>
  buildAirtimeLeaderboard(talents, streams);

describe('<AirtimeLeaderboard />', () => {
  it('ranks hosts by airtime, highest first', () => {
    render(
      <AirtimeLeaderboard
        entries={entriesOf(
          [talent('a'), talent('b')],
          [hosted('s1', 'a', 60), hosted('s2', 'b', 120)],
        )}
      />,
    );
    const rows = screen.getAllByTestId(/^leaderboard-row-/);
    expect(rows[0]).toHaveAttribute('data-testid', 'leaderboard-row-b');
    expect(rows[1]).toHaveAttribute('data-testid', 'leaderboard-row-a');
  });

  it('renders the empty state when nobody hosted anything', () => {
    render(<AirtimeLeaderboard entries={entriesOf([talent('a')], [])} />);
    expect(screen.getByTestId('leaderboard-empty')).toBeInTheDocument();
  });

  it('expands beyond the default limit when toggled', async () => {
    const user = userEvent.setup();
    const talents = Array.from({ length: 5 }, (_, i) => talent(`t${i}`));
    const streams = talents.map((t, i) => hosted(`s${i}`, t.id, (i + 1) * 10));
    render(<AirtimeLeaderboard entries={entriesOf(talents, streams)} defaultLimit={2} />);

    expect(screen.getAllByTestId(/^leaderboard-row-/)).toHaveLength(2);
    await user.click(screen.getByTestId('leaderboard-toggle'));
    expect(screen.getAllByTestId(/^leaderboard-row-/)).toHaveLength(5);
  });
});

describe('<AirtimeLeaderboard /> navigation', () => {
  const entries = entriesOf([talent('pekora')], [hosted('s1', 'pekora', 60)]);

  it('uses the locale-aware path the page supplies, so the link keeps the language', () => {
    render(<AirtimeLeaderboard entries={entries} talentHref={(id) => `/ja/talents/${id}`} />);
    expect(screen.getByTestId('leaderboard-link-pekora')).toHaveAttribute(
      'href',
      '/ja/talents/pekora',
    );
  });

  it('falls back to the locale-less path so the component stands alone', () => {
    render(<AirtimeLeaderboard entries={entries} />);
    expect(screen.getByTestId('leaderboard-link-pekora')).toHaveAttribute(
      'href',
      '/talents/pekora',
    );
  });
});

import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { RankingBoard } from './RankingBoard';

const base = {
  testId: 'board',
  emptyText: 'Nothing here yet — check back after the next sweep.',
  listAria: 'Rows ordered by their own recent pace',
};

describe('<RankingBoard />', () => {
  it('shows the encouraging empty state instead of an empty list', () => {
    render(
      <RankingBoard {...base} empty footnote="how this is ordered" dataAsOf="Data as of 1 Jan">
        <li>should not render</li>
      </RankingBoard>,
    );
    expect(screen.getByTestId('board-empty')).toHaveTextContent(base.emptyText);
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
    expect(screen.queryByText('should not render')).not.toBeInTheDocument();
  });

  it('omits the footnote and provenance in the empty state — there is nothing to qualify', () => {
    render(
      <RankingBoard {...base} empty footnote="how this is ordered" dataAsOf="Data as of 1 Jan">
        {null}
      </RankingBoard>,
    );
    expect(screen.queryByTestId('board-footnote')).not.toBeInTheDocument();
    expect(screen.queryByTestId('board-as-of')).not.toBeInTheDocument();
  });

  it('renders the rows in an ordered list with an accessible name', () => {
    render(
      <RankingBoard {...base} empty={false}>
        <li>first</li>
        <li>second</li>
      </RankingBoard>,
    );
    const list = screen.getByRole('list', { name: base.listAria });
    expect(list.tagName).toBe('OL');
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
  });

  it('renders the footnote that states how the order was derived', () => {
    render(
      <RankingBoard {...base} empty={false} footnote="Ranked against each talent's own pace">
        <li>row</li>
      </RankingBoard>,
    );
    expect(screen.getByTestId('board-footnote')).toHaveTextContent(
      "Ranked against each talent's own pace",
    );
  });

  it('renders provenance when the board has a compute time', () => {
    render(
      <RankingBoard {...base} empty={false} dataAsOf="Data as of 1 Jan 2026">
        <li>row</li>
      </RankingBoard>,
    );
    expect(screen.getByTestId('board-as-of')).toHaveTextContent('Data as of 1 Jan 2026');
  });

  it('omits provenance when there is no compute time — never a fabricated date', () => {
    render(
      <RankingBoard {...base} empty={false} dataAsOf={null}>
        <li>row</li>
      </RankingBoard>,
    );
    expect(screen.queryByTestId('board-as-of')).not.toBeInTheDocument();
  });

  it('renders the defs slot above the rows', () => {
    const { container } = render(
      <RankingBoard {...base} empty={false} defs={<svg data-testid="board-defs" />}>
        <li>row</li>
      </RankingBoard>,
    );
    expect(screen.getByTestId('board-defs')).toBeInTheDocument();
    expect(container.querySelector('[data-testid="board"]')).toBeInTheDocument();
  });
});

import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { buildBranchMatrixByYear } from '@/domain/branch/branch-matrix';
import type { Stream, Talent } from '@/domain/types';

import { BranchMatrix } from './BranchMatrix';
import { OLD_BRANCHES, OLD_COUNTS, STORED_BEFORE_MERGE } from './stored-before-merge';

const talent = (id: string, generation: Talent['generation']): Talent => ({
  id,
  name: id,
  generation,
  debutDate: '2020-01-01',
  birthday: null,
  color: '#ffffff',
});

const collab = (id: string, participantIds: string[]): Stream => ({
  id,
  title: id,
  hostId: participantIds[0],
  startedAt: '2024-01-01T00:00:00Z',
  durationMin: 60,
  kind: 'collab',
  participantIds,
  tags: [],
});

const talents = [talent('jp1', 'gen1'), talent('en1', 'en_myth')];

// The component takes the prebuilt matrices (as the pages compute them server-side).
const matrixOf = (streams: Stream[]) => buildBranchMatrixByYear(talents, streams);

describe('<BranchMatrix />', () => {
  it('renders the matrix figure and an sr-only data table', () => {
    render(<BranchMatrix matrixByYear={matrixOf([collab('s', ['jp1', 'en1'])])} />);
    expect(screen.getByTestId('branch-matrix')).toBeInTheDocument();
    expect(screen.getByText(/Collab streams between hololive branches/i)).toBeInTheDocument();
  });

  it('uses a dark label on the brightest cell and a white one on the rest', () => {
    const { container } = render(
      <BranchMatrix matrixByYear={matrixOf([collab('s', ['jp1', 'en1'])])} />,
    );
    const labels = [...container.querySelectorAll('[data-testid^="matrix-label-"]')];
    const fillOf = (text: string) =>
      new Set(labels.filter((el) => el.textContent === text).map((el) => el.getAttribute('fill')));
    expect(fillOf('1')).toEqual(new Set(['#000000']));
    expect(fillOf('0')).toEqual(new Set(['#ffffff']));
  });

  it('counts the JP×EN bridge (a non-zero cell appears)', () => {
    render(<BranchMatrix matrixByYear={matrixOf([collab('s', ['jp1', 'en1'])])} />);
    expect(screen.getAllByText('1').length).toBeGreaterThan(0);
  });

  it('filters by year', async () => {
    const user = userEvent.setup();
    render(<BranchMatrix matrixByYear={matrixOf([collab('s', ['jp1', 'en1'])])} />);
    const yearChip = screen.getByTestId('matrix-year-2024');
    await user.click(yearChip);
    expect(yearChip).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('matrix-year-all')).toHaveAttribute('aria-pressed', 'false');
  });

  it('still shows a matrix that was stored while DEV_IS was a branch', () => {
    const { container } = render(<BranchMatrix matrixByYear={STORED_BEFORE_MERGE} />);

    // The table: the names of the columns, then each row's name and numbers.
    const [head, ...rows] = screen.getAllByRole('row');
    const cellsOf = (row: HTMLElement) =>
      [
        ...within(row).queryAllByRole('columnheader'),
        ...within(row).queryAllByRole('rowheader'),
        ...within(row).queryAllByRole('cell'),
      ].map((cell) => cell.textContent);
    expect(cellsOf(head)).toEqual(['Branch', ...OLD_BRANCHES]);
    expect(rows.map(cellsOf)).toEqual(
      OLD_BRANCHES.map((branch, row) => [branch, ...OLD_COUNTS[row].map(String)]),
    );

    // The chart: each number is under its column's name and beside its row's.
    const names = [...container.querySelectorAll('svg text:not([data-testid])')];
    const columnNames = names.slice(0, 4);
    const rowNames = names.slice(4);
    expect(columnNames.map((name) => name.textContent)).toEqual([...OLD_BRANCHES]);
    expect(rowNames.map((name) => name.textContent)).toEqual([...OLD_BRANCHES]);
    const numbers = [...container.querySelectorAll('[data-testid^="matrix-label-"]')];
    expect(numbers).toHaveLength(16);
    for (const [row, counts] of OLD_COUNTS.entries()) {
      for (const [column, count] of counts.entries()) {
        const number = numbers.find((el) => el.textContent === String(count));
        expect(number?.getAttribute('x')).toBe(columnNames[column].getAttribute('x'));
        expect(number?.getAttribute('y')).toBe(rowNames[row].getAttribute('y'));
      }
    }
  });
});

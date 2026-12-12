import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { buildBranchMatrixByYear, emptyBranchMatrixByYear } from '@/domain/branch/branch-matrix';
import type { Stream, Talent } from '@/domain/types';
import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';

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

const collab = (id: string, participantIds: string[], startedAt = '2024-01-01T00:00:00Z') => ({
  id,
  title: id,
  hostId: participantIds[0],
  startedAt,
  durationMin: 60,
  kind: 'collab' as const,
  participantIds,
  tags: [],
});

const talents = [
  talent('jp1', 'gen1'),
  talent('jp2', 'gen2'),
  talent('en1', 'en_myth'),
  talent('id1', 'id_gen1'),
];

// The component takes the prebuilt matrices (as the pages compute them server-side).
const matrixOf = (streams: Stream[]) => buildBranchMatrixByYear(talents, streams);

const STREAMS: Stream[] = [
  collab('a', ['jp1', 'en1']),
  collab('b', ['jp1', 'en1'], '2025-03-01T00:00:00Z'),
  collab('c', ['jp1', 'jp2']),
  collab('d', ['en1', 'id1'], '2025-04-01T00:00:00Z'),
];

const labels = ja.collabView.crossBranch;

const cellsOf = (row: HTMLElement) =>
  [
    ...within(row).queryAllByRole('columnheader'),
    ...within(row).queryAllByRole('rowheader'),
    ...within(row).queryAllByRole('cell'),
  ].map((cell) => cell.textContent);

describe('<BranchMatrix />', () => {
  it('says the JP–EN count in a sentence, then the other pairs', () => {
    render(<BranchMatrix matrixByYear={matrixOf(STREAMS)} labels={labels} locale="ja" />);
    expect(screen.getByTestId('matrix-headline')).toHaveTextContent(
      'JPとENが一緒に出た企画は 2回。JPとIDは0回、ENとIDは1回。',
    );
  });

  it('is a table of numbers with the branches on both sides', () => {
    render(<BranchMatrix matrixByYear={matrixOf(STREAMS)} labels={labels} locale="ja" />);
    const [head, ...rows] = screen.getAllByRole('row');
    expect(cellsOf(head)).toEqual(['ブランチ', 'JP', 'EN', 'ID']);
    expect(rows.map(cellsOf)).toEqual([
      ['JP', '1', '2', '0'],
      ['EN', '2', '0', '1'],
      ['ID', '0', '1', '0'],
    ]);
    expect(screen.getByRole('table')).toHaveAccessibleName(/全期間/);
  });

  it('dims only the diagonal', () => {
    render(<BranchMatrix matrixByYear={matrixOf(STREAMS)} labels={labels} locale="ja" />);
    const dimmed = document.querySelectorAll('[data-diagonal="true"]');
    expect([...dimmed].map((cell) => cell.getAttribute('data-testid'))).toEqual([
      'matrix-label-JP-JP',
      'matrix-label-EN-EN',
      'matrix-label-ID-ID',
    ]);
  });

  it('switches to one year, newest year first in the switch', async () => {
    const user = userEvent.setup();
    render(<BranchMatrix matrixByYear={matrixOf(STREAMS)} labels={labels} locale="ja" />);
    const group = screen.getByRole('group', { name: labels.yearsAria });
    expect(
      within(group)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['全期間', '2025', '2024']);

    await user.click(screen.getByTestId('matrix-year-2025'));
    expect(screen.getByTestId('matrix-year-2025')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('matrix-year-all')).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByTestId('matrix-headline')).toHaveTextContent('JPとENが一緒に出た企画は 1回');
    expect(screen.getByRole('table')).toHaveAccessibleName(/2025年/);
  });

  it('formats the numbers for the locale, in English too', () => {
    const many = Array.from({ length: 1200 }, (_, i) => collab(`s${i}`, ['jp1', 'en1']));
    render(
      <BranchMatrix matrixByYear={matrixOf(many)} labels={en.collabView.crossBranch} locale="en" />,
    );
    expect(screen.getByTestId('matrix-headline')).toHaveTextContent(
      'JP and EN were in 1,200 collabs together.',
    );
  });

  it('says "1 collab" in the singular, and 2 in the plural (#362)', () => {
    const { rerender } = render(
      <BranchMatrix
        matrixByYear={matrixOf([collab('a', ['jp1', 'en1'])])}
        labels={en.collabView.crossBranch}
        locale="en"
      />,
    );
    expect(screen.getByTestId('matrix-headline')).toHaveTextContent(
      'JP and EN were in 1 collab together.',
    );
    rerender(
      <BranchMatrix
        matrixByYear={matrixOf([collab('a', ['jp1', 'en1']), collab('b', ['jp1', 'en1'])])}
        labels={en.collabView.crossBranch}
        locale="en"
      />,
    );
    expect(screen.getByTestId('matrix-headline')).toHaveTextContent(
      'JP and EN were in 2 collabs together.',
    );
  });

  it('says when the snapshot was counted, as a Japan date (UI_SPEC principle 3)', () => {
    render(
      <BranchMatrix
        matrixByYear={matrixOf(STREAMS)}
        labels={labels}
        locale="ja"
        computedAt="2026-12-03T18:30:00Z"
      />,
    );
    expect(screen.getByTestId('matrix-computed-at')).toHaveTextContent('集計日: 2026年12月4日');
  });

  it('leaves the date out when it is unknown or unreadable', () => {
    const { rerender } = render(
      <BranchMatrix matrixByYear={matrixOf(STREAMS)} labels={labels} locale="ja" />,
    );
    expect(screen.queryByTestId('matrix-computed-at')).not.toBeInTheDocument();
    rerender(
      <BranchMatrix
        matrixByYear={matrixOf(STREAMS)}
        labels={labels}
        locale="ja"
        computedAt="not a date"
      />,
    );
    expect(screen.queryByTestId('matrix-computed-at')).not.toBeInTheDocument();
  });

  it('says there is nothing yet instead of a grid of zeros', () => {
    render(<BranchMatrix matrixByYear={emptyBranchMatrixByYear()} labels={labels} locale="ja" />);
    expect(screen.getByTestId('matrix-empty')).toHaveTextContent(labels.empty);
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('says it waits for the recount when the stored matrix was counted the old way', () => {
    render(
      <BranchMatrix
        matrixByYear={emptyBranchMatrixByYear()}
        labels={labels}
        locale="ja"
        waitingForRecount
      />,
    );
    expect(screen.getByTestId('matrix-empty')).toHaveTextContent(labels.waiting);
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('still shows a matrix that was stored while DEV_IS was a branch', () => {
    render(<BranchMatrix matrixByYear={STORED_BEFORE_MERGE} labels={labels} locale="ja" />);
    const [head, ...rows] = screen.getAllByRole('row');
    expect(cellsOf(head)).toEqual(['ブランチ', ...OLD_BRANCHES]);
    expect(rows.map(cellsOf)).toEqual(
      OLD_BRANCHES.map((branch, row) => [branch, ...OLD_COUNTS[row].map(String)]),
    );
  });
});

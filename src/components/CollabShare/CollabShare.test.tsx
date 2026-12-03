import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { buildCollabShare } from '@/domain/collab/collab-share';
import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';

import { CollabShare } from './CollabShare';

const share = buildCollabShare([
  { startedAt: '2025-05-01T00:00:00Z', kind: 'collab' },
  { startedAt: '2025-06-01T00:00:00Z', kind: 'solo' },
  { startedAt: '2026-01-01T00:00:00Z', kind: 'collab' },
  { startedAt: '2026-02-01T00:00:00Z', kind: 'solo' },
  { startedAt: '2026-03-01T00:00:00Z', kind: 'solo' },
  { startedAt: '2026-12-03T05:00:00Z', kind: 'solo' },
]);

describe('<CollabShare />', () => {
  it('says the newest year’s share in a sentence', () => {
    render(<CollabShare share={share} labels={ja.collabView.share} locale="ja" />);
    expect(screen.getByTestId('collab-share-headline')).toHaveTextContent(
      '2026年は、配信の 25% がほかの人と一緒の配信',
    );
  });

  it('gives every bar its number for screen readers', () => {
    render(<CollabShare share={share} labels={ja.collabView.share} locale="ja" />);
    const list = screen.getByRole('list', { name: ja.collabView.share.chartAria });
    expect(
      within(list)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(['20252025年 50%', '20262026年 25%']);
  });

  it('scales the bars to the highest share', () => {
    render(<CollabShare share={share} labels={ja.collabView.share} locale="ja" />);
    const bar = (year: number) =>
      screen.getByTestId(`collab-share-${year}`).querySelector('span > span') as HTMLElement;
    expect(bar(2025).style.height).toBe('100%');
    expect(bar(2026).style.height).toBe('50%');
  });

  it('says how far the newest year runs, as a date in Japan', () => {
    render(<CollabShare share={share} labels={ja.collabView.share} locale="ja" />);
    expect(screen.getByText(/2026年は12月3日まで。/)).toBeInTheDocument();
  });

  it('is in English on the English page', () => {
    render(<CollabShare share={share} labels={en.collabView.share} locale="en" />);
    expect(screen.getByTestId('collab-share-headline')).toHaveTextContent(
      'In 2026, 25% of streams had someone else on them',
    );
    expect(screen.getByText(/2026 runs to December 3\./)).toBeInTheDocument();
  });

  it('says there are no streams yet', () => {
    render(<CollabShare share={buildCollabShare([])} labels={ja.collabView.share} locale="ja" />);
    expect(screen.getByTestId('collab-share-empty')).toHaveTextContent(ja.collabView.share.empty);
  });
});

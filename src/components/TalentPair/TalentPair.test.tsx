import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { buildPairSummary } from '@/domain/talent/pair-summary';
import ja from '@/i18n/dictionaries/ja.json';

import { TalentPair, type TalentPairPerson, type TalentPairRow } from './TalentPair';

// `next/image` validates `remotePatterns` from next.config, which jsdom doesn't load.
vi.mock('next/image', () => ({
  __esModule: true,
  default: ({ src, alt }: { src: string; alt: string }) => (
    // biome-ignore lint/performance/noImgElement: test stub for next/image
    <img src={src} alt={alt} />
  ),
}));

const person = (id: string, name: string, nameColor: string | null): TalentPairPerson => ({
  id,
  name,
  color: '#123456',
  nameColor,
});

const ROWS: TalentPairRow[] = [
  { id: 'v1', title: 'one', startedAt: '2026-10-20T11:00:00Z', durationMin: 60, host: 'first' },
  { id: 'v2', title: 'two', startedAt: '2026-09-02T12:00:00Z', durationMin: 60, host: 'second' },
  { id: 'v3', title: 'three', startedAt: '2026-07-12T05:00:00Z', durationMin: 60, host: 'others' },
];
const pair = { first: 'miko', second: 'suisei' };

function renderRows(first: TalentPairPerson, second: TalentPairPerson) {
  render(
    <TalentPair
      first={first}
      second={second}
      summary={buildPairSummary(
        [
          {
            id: 'v1',
            hostId: 'miko',
            startedAt: '2026-10-20T11:00:00Z',
            durationMin: 60,
            tags: [],
            title: '',
          },
          {
            id: 'v2',
            hostId: 'suisei',
            startedAt: '2026-09-02T12:00:00Z',
            durationMin: 60,
            tags: [],
            title: '',
          },
          {
            id: 'v3',
            hostId: 'fubuki',
            startedAt: '2026-07-12T05:00:00Z',
            durationMin: 60,
            tags: [],
            title: '',
          },
        ],
        pair,
      )}
      importedThrough={null}
      host={null}
      filteredCount={3}
      page={1}
      totalPages={1}
      rows={ROWS}
      labels={ja.talent.pair}
      locale="ja"
    />,
  );
}

describe('<TalentPair /> rows', () => {
  it('colours whose stream it is: each person in their name colour, anyone else muted', () => {
    renderRows(
      person('miko', 'さくらみこ', '#ff9cb4'),
      person('suisei', '星街すいせい', '#50e5f9'),
    );
    const first = screen.getByTestId('pair-row-host-v1');
    const second = screen.getByTestId('pair-row-host-v2');
    const others = screen.getByTestId('pair-row-host-v3');
    expect(first).toHaveTextContent('さくらみこの配信');
    expect(first).toHaveStyle({ color: '#ff9cb4' });
    expect(second).toHaveTextContent('星街すいせいの配信');
    expect(second).toHaveStyle({ color: '#50e5f9' });
    // Muted like the date around it: no colour of its own, never the accent.
    expect(others).toHaveTextContent('ほかの人の配信');
    expect(others.getAttribute('style')).toBeNull();
    expect(others.className).not.toContain('text-accent');
    expect(others.parentElement?.className).toContain('text-muted');
  });

  it('uses the site text colour for someone with no name colour', () => {
    renderRows(person('miko', 'さくらみこ', null), person('suisei', '星街すいせい', '#50e5f9'));
    const first = screen.getByTestId('pair-row-host-v1');
    expect(first.getAttribute('style')).toBeNull();
    expect(first.className).toContain('text-ink');
  });
});

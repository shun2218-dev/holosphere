import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { buildPairData } from '@/domain/talent/pair-summary';
import { type PairStreamFact, selectPairPage } from '@/domain/talent/talent-pair';
import ja from '@/i18n/dictionaries/ja.json';

import { TalentPair, type TalentPairPerson } from './TalentPair';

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

const fact = (id: string, hostId: string, startedAt: string): PairStreamFact => ({
  id,
  hostId,
  startedAt,
  durationMin: 60,
  tags: [],
  title: id,
  views: null,
});

const FACTS = [
  fact('v1', 'miko', '2026-10-20T11:00:00Z'),
  fact('v2', 'suisei', '2026-09-02T12:00:00Z'),
  fact('v3', 'fubuki', '2026-07-12T05:00:00Z'),
  fact('v4', 'towa', '2026-06-12T05:00:00Z'),
];
const pair = { first: 'miko', second: 'suisei' };

function renderRows(
  first: TalentPairPerson,
  second: TalentPairPerson,
  people: Record<string, TalentPairPerson> = {},
) {
  const data = buildPairData(FACTS, pair);
  const list = selectPairPage(data.sessions, pair, { host: null, sort: 'newest', page: 1 });
  render(
    <TalentPair
      first={first}
      second={second}
      people={people}
      summary={data.summary}
      importedThrough={null}
      host={null}
      sort="newest"
      filteredCount={list.filteredCount}
      page={list.page}
      totalPages={list.totalPages}
      rows={list.rows}
      firstCollab={null}
      mostWatched={null}
      shorts={[]}
      allShorts={false}
      labels={ja.talent.pair}
      breadcrumbLabel={ja.nav.breadcrumb}
      summaryLabels={ja.summary.pair}
      locale="ja"
    />,
  );
}

describe('<TalentPair /> rows', () => {
  it('colours whose stream it is: each in their name colour, someone unknown muted', () => {
    renderRows(
      person('miko', 'さくらみこ', '#ff9cb4'),
      person('suisei', '星街すいせい', '#50e5f9'),
      { towa: person('towa', '常闇トワ', '#cabaff') },
    );
    const first = screen.getByTestId('pair-row-host-v1');
    const second = screen.getByTestId('pair-row-host-v2');
    const unknown = screen.getByTestId('pair-row-host-v3');
    const towa = screen.getByTestId('pair-row-host-v4');
    expect(first).toHaveTextContent('さくらみこの配信');
    expect(first).toHaveStyle({ color: '#ff9cb4' });
    expect(second).toHaveTextContent('星街すいせいの配信');
    expect(second).toHaveStyle({ color: '#50e5f9' });
    // Someone else the page knows: their name, in their colour (HP-small-sp).
    expect(towa).toHaveTextContent('常闇トワの配信');
    expect(towa).toHaveStyle({ color: '#cabaff' });
    // Someone the page doesn't know: muted like the date, never the accent.
    expect(unknown).toHaveTextContent('ほかの人の配信');
    expect(unknown.getAttribute('style')).toBeNull();
    expect(unknown.className).toContain('text-muted');
    expect(unknown.className).not.toContain('text-accent');
  });

  it('uses the site text colour for someone with no name colour', () => {
    renderRows(person('miko', 'さくらみこ', null), person('suisei', '星街すいせい', '#50e5f9'));
    const first = screen.getByTestId('pair-row-host-v1');
    expect(first.getAttribute('style')).toBeNull();
    expect(first.className).toContain('text-ink');
  });

  it('sorts and filters four collabs, and says when the list is all of them', () => {
    renderRows(person('miko', 'さくらみこ', null), person('suisei', '星街すいせい', null));
    // Four collabs: not small, so the sort and filters are there.
    expect(screen.getByTestId('pair-sort')).toBeInTheDocument();
    expect(screen.getByTestId('pair-all-shown')).toHaveTextContent('すべて表示しています。');
  });

  it('keeps the filter note to the phone when the chips don’t overlap (#448)', () => {
    renderRows(person('miko', 'さくらみこ', null), person('suisei', '星街すいせい', null));
    // No collab is on two channels here: the note is only 「横にスクロール」, a phone's.
    const note = screen.getByTestId('pair-filter-note');
    expect(note).toHaveTextContent('横にスクロール。');
    expect(note.className).toContain('lg:hidden');
  });

  it('marks the current sort and filter as current, not as a page (#448)', () => {
    renderRows(person('miko', 'さくらみこ', null), person('suisei', '星街すいせい', null));
    expect(screen.getByTestId('pair-sort-newest')).toHaveAttribute('aria-current', 'true');
    expect(screen.getByTestId('pair-filter-all')).toHaveAttribute('aria-current', 'true');
  });

  it('says a length or a view count is not known, in words as well as a dash', () => {
    renderRows(person('miko', 'さくらみこ', null), person('suisei', '星街すいせい', null));
    expect(screen.getByTestId('pair-row-views-v1')).toHaveTextContent('—再生数は不明');
    expect(screen.getByTestId('pair-row-length-v1')).toHaveTextContent('長さ 1時間');
  });
});

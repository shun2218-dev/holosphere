import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { AnchorHTMLAttributes } from 'react';
import { Activity } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import ja from '@/i18n/dictionaries/ja.json';

import {
  type SongGroupView,
  type SongRowView,
  TalentSongList,
  type TalentSongListProps,
} from './TalentSongList';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('next/link', () => ({
  default: ({
    href,
    scroll: _scroll,
    ...rest
  }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string; scroll?: boolean }) => (
    <a href={href} {...rest} />
  ),
}));
vi.mock('@/components/VideoArt/VideoArt', () => ({ VideoArt: () => null }));

const l = ja.music.talent.list;
const HREF = '/ja/talents/sora/music/rows?tab=shorts';

const row = (id: string): SongRowView => ({
  id,
  title: id,
  kind: 'Shorts',
  original: false,
  date: '10月24日',
  host: null,
  views: '1万回',
  viewsHidden: null,
  gain: null,
  milestone: null,
  hub: null,
});
const group = (key: string, ids: string[]): SongGroupView => ({
  key,
  heading: `${key}年`,
  count: `${ids.length}本`,
  rows: ids.map(row),
});
const ids = (prefix: string, from: number, count: number) =>
  Array.from({ length: count }, (_, i) => `${prefix}${from + i}`);

const props = (over: Partial<TalentSongListProps>): TalentSongListProps => ({
  viewKey: HREF,
  heading: l.heading,
  locale: 'ja',
  tabs: [],
  tabsLabel: l.tabsAria,
  chips: [],
  chipsLabel: l.filtersAria,
  sort: { label: l.sort, options: [] },
  search: {
    action: '/',
    q: '',
    hidden: [],
    label: l.search,
    submit: l.searchSubmit,
    clearText: l.clearText,
  },
  columns: l.columns,
  gainLabels: { window: l.gainWindow, none: l.gainNone },
  groups: [],
  total: 0,
  rowsHref: HREF,
  moreLabel: l.more,
  moreFailed: l.moreFailed,
  empty: { text: l.empty, clear: null },
  ...over,
});

const rowCount = () => document.querySelectorAll('[data-song-row]').length;
const more = () => screen.queryByTestId('talent-songs-more');
const batch = (groups: SongGroupView[], next: number | null, total: number) =>
  Promise.resolve(Response.json({ groups, next, total }));

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

// No `matchMedia` in jsdom: the list counts as a phone, 12 rows at a time.
describe('「もっと見る」 past the first batch (#428)', () => {
  it('asks for the batch the server named, even when a repeated row made fewer rows', async () => {
    render(<TalentSongList {...props({ groups: [group('2026', ids('a', 0, 12))], total: 50 })} />);
    // The list changed: a11 comes again, and the next batch starts at 24.
    fetchMock.mockReturnValueOnce(batch([group('2026', ['a11', ...ids('b', 0, 11)])], 24, 50));
    fireEvent.click(more() as HTMLElement);
    await waitFor(() => expect(rowCount()).toBe(23));
    expect(fetchMock.mock.calls[0][0]).toBe(`${HREF}&from=12`);

    fetchMock.mockReturnValueOnce(batch([group('2025', ids('c', 0, 12))], 36, 50));
    fireEvent.click(more() as HTMLElement);
    await waitFor(() => expect(rowCount()).toBe(35));
    // Not 23, the rows here: the server's own count.
    expect(fetchMock.mock.calls[1][0]).toBe(`${HREF}&from=24`);
    // Each row once.
    const shown = [...document.querySelectorAll('[data-song-row]')].map((e) =>
      e.getAttribute('data-testid'),
    );
    expect(new Set(shown).size).toBe(shown.length);
  });

  it('keeps going while the server says more follow, past the count the page had', async () => {
    render(<TalentSongList {...props({ groups: [group('2026', ids('a', 0, 12))], total: 24 })} />);
    // One more song came in since the page was sent.
    fetchMock.mockReturnValueOnce(batch([group('2026', ids('b', 0, 12))], 24, 25));
    fireEvent.click(more() as HTMLElement);
    await waitFor(() => expect(rowCount()).toBe(24));
    expect(more()).not.toBeNull();
    expect(more()).toHaveTextContent('あと1本');

    fetchMock.mockReturnValueOnce(batch([group('2025', ['c0'])], null, 25));
    fireEvent.click(more() as HTMLElement);
    await waitFor(() => expect(rowCount()).toBe(25));
    expect(fetchMock.mock.calls[1][0]).toBe(`${HREF}&from=24`);
    expect(more()).toBeNull();
  });

  it('a batch cancelled by hiding the page leaves a working button when it comes back', async () => {
    fetchMock.mockImplementation(
      (_url: string, { signal }: { signal: AbortSignal }) =>
        new Promise((_resolve, reject) =>
          signal.addEventListener('abort', () => reject(new DOMException('', 'AbortError'))),
        ),
    );
    const page = (mode: 'visible' | 'hidden') => (
      <Activity mode={mode}>
        <TalentSongList {...props({ groups: [group('2026', ids('a', 0, 12))], total: 50 })} />
      </Activity>
    );
    const { rerender } = render(page('visible'));
    fireEvent.click(more() as HTMLElement);
    await waitFor(() => expect(more()).toHaveAttribute('aria-busy', 'true'));
    const signal = fetchMock.mock.calls[0][1].signal as AbortSignal;

    // The reader leaves (Next keeps the page in a hidden Activity), then comes back.
    await act(async () => rerender(page('hidden')));
    expect(signal.aborted).toBe(true);
    await act(async () => rerender(page('visible')));

    expect(more()).not.toHaveAttribute('aria-busy');
    fetchMock.mockReturnValueOnce(batch([group('2026', ids('b', 0, 12))], null, 24));
    fireEvent.click(more() as HTMLElement);
    await waitFor(() => expect(rowCount()).toBe(24));
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(screen.getByRole('status')).toHaveTextContent('');
  });
});

describe('the sort (#520)', () => {
  it('has the icon instead of the word, and both controls keep the name', () => {
    const options = [{ id: 'new', label: '新しい順', href: '/', active: true }];
    render(<TalentSongList {...props({ sort: { label: l.sort, options } })} />);
    expect(screen.queryByText(l.sort)).toBeNull();
    expect(screen.getByRole('combobox', { name: l.sort })).toHaveValue('new');
    expect(screen.getByRole('list', { name: l.sort })).toContainElement(
      screen.getByRole('link', { name: '新しい順' }),
    );
    expect(screen.getByTestId('icon-sort')).toHaveAttribute('aria-hidden', 'true');
  });
});

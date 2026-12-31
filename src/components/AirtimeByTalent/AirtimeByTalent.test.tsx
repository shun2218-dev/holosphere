import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { AirtimeEntry } from '@/domain/talent/leaderboard';
import ja from '@/i18n/dictionaries/ja.json';

import { AirtimeByTalent } from './AirtimeByTalent';

const entry = (
  talentId: string,
  name: string,
  generation: AirtimeEntry['generation'],
  liveMinutes: number,
  streamCount: number,
): AirtimeEntry => ({ talentId, name, color: '#88D2FF', generation, streamCount, liveMinutes });

const ENTRIES = [
  entry('pekora', '兎田ぺこら', 'gen3', 90_000, 1_200),
  entry('miko', 'さくらみこ', 'gen0', 120, 1),
  entry('kobo', 'こぼ・かなえる', 'id_gen3', 75, 3),
];

describe('<AirtimeByTalent />', () => {
  it('starts closed', () => {
    render(<AirtimeByTalent entries={ENTRIES} labels={ja.activity.airtime} locale="ja" />);
    expect(screen.getByTestId('airtime-by-talent')).not.toHaveAttribute('open');
    expect(screen.getByText(ja.activity.airtime.summary)).toBeInTheDocument();
    // The note is in the summary, so it shows while closed (#419 review).
    expect(screen.getByTestId('airtime-note').closest('summary')).not.toBeNull();
  });

  it('lists talents by branch and name, never by airtime, with no rank', () => {
    render(<AirtimeByTalent entries={ENTRIES} labels={ja.activity.airtime} locale="ja" />);
    const jp = screen.getByRole('heading', { name: 'JP', hidden: true }).closest('section');
    if (!jp) throw new Error('no JP section');
    const names = within(jp)
      .getAllByRole('link', { hidden: true })
      .map((link) => link.querySelector('span')?.textContent);
    expect(names).toEqual(['さくらみこ', '兎田ぺこら']);
    expect(screen.queryByRole('list', { hidden: true, name: /rank/i })).toBeNull();
    expect(jp.querySelector('ol')).toBeNull();
  });

  it('shows each talent’s airtime and streams in Japanese, linking to their page', () => {
    render(<AirtimeByTalent entries={ENTRIES} labels={ja.activity.airtime} locale="ja" />);
    expect(screen.getByTestId('airtime-row-miko')).toHaveTextContent('2時間・1本');
    expect(screen.getByTestId('airtime-row-pekora')).toHaveTextContent('1,500時間・1,200本');
    expect(screen.getByTestId('airtime-link-kobo')).toHaveAttribute('href', '/ja/talents/kobo');
  });

  it('says so when there is no airtime', () => {
    render(<AirtimeByTalent entries={[]} labels={ja.activity.airtime} locale="ja" />);
    expect(screen.getByTestId('airtime-empty')).toHaveTextContent(ja.activity.airtime.empty);
  });
});

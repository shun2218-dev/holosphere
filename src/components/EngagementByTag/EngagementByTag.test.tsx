import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';

import { EngagementByTag, type EngagementByTagProps } from './EngagementByTag';

const tags = [
  { tag: 'Crystar', medianDensity: 0.26, sampleSize: 11 },
  { tag: 'AC/DC 100%?#', medianDensity: 0.2544, sampleSize: 1 },
  { tag: '歌枠', medianDensity: 0.25, sampleSize: 1234 },
];

const show = (props: Partial<EngagementByTagProps> = {}) =>
  render(
    <EngagementByTag
      tags={tags}
      minSampleSize={5}
      computedAt="2026-10-25T12:00:00.000Z"
      locale="ja"
      labels={ja.engagementByTag}
      {...props}
    />,
  );
const english = { locale: 'en', labels: en.engagementByTag } as const;

describe('<EngagementByTag />', () => {
  it('links every tag to its own page, in the order given', () => {
    show();
    const links = within(screen.getByRole('list')).getAllByRole('link');
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '/ja/tags/Crystar',
      '/ja/tags/AC%2FDC%20100~25%3F%23',
      `/ja/tags/${encodeURIComponent('歌枠')}`,
    ]);
    expect(links.map((link) => link.textContent)).toEqual([
      'Crystar 26%、11配信',
      'AC/DC 100%?# 25.4%、1配信',
      '歌枠 25%、1,234配信',
    ]);
  });

  it('writes one stream and several in English', () => {
    show(english);
    const links = screen.getAllByRole('link');
    expect(links[0]).toHaveTextContent('Crystar 26%, 11 streams');
    expect(links[1]).toHaveTextContent('25.4%, 1 stream');
    expect(links[1]).not.toHaveTextContent('streams');
  });

  it.each([
    [0, 'タグごとの反応の割合', 'Response rates by tag'],
    [1, '反応の割合が高いタグ', 'The tag with the highest response rate'],
    [3, '反応の割合が高い3のタグ', 'The 3 tags with the highest response rates'],
  ])('has a heading for the real number of tags: %d', (count, inJapanese, inEnglish) => {
    const { unmount } = show({ tags: tags.slice(0, count) });
    expect(screen.getByRole('heading')).toHaveTextContent(new RegExp(`^${inJapanese}$`));
    unmount();
    show({ ...english, tags: tags.slice(0, count) });
    expect(screen.getByRole('heading')).toHaveTextContent(new RegExp(`^${inEnglish}$`));
  });

  it('explains the numbers: the formula, the streams counted, the minimum, the names and the date', () => {
    const { unmount } = show();
    expect(screen.getByText(/「（高評価＋コメント）÷再生数」の中央値/)).toBeInTheDocument();
    const notes = screen.getByTestId('engagement-notes');
    expect(notes).toHaveTextContent(
      '5配信未満のタグは除いています。タレント名だと確認できているタグは除いています。2026年10月25日時点',
    );
    expect(notes).toHaveTextContent('再生数、高評価、コメント数がそろっている配信だけ');
    unmount();
    show(english);
    expect(screen.getByTestId('engagement-notes')).toHaveTextContent(
      "Tags with fewer than 5 of these streams aren't included. Tags known to be talents' names aren't included. As of Oct 25, 2026",
    );
  });

  it('leaves out a minimum or a date it doesn’t know', () => {
    show({ minSampleSize: 0, computedAt: null });
    expect(screen.getByTestId('engagement-notes').textContent).toBe(
      ja.engagementByTag.counted + ja.engagementByTag.namesNote,
    );
  });

  it('never calls the tags games', () => {
    expect(JSON.stringify(ja.engagementByTag)).not.toContain('ゲーム');
    expect(JSON.stringify(en.engagementByTag)).not.toMatch(/game/i);
  });

  it('has an empty state without a list or notes', () => {
    show({ tags: [] });
    expect(screen.getByTestId('engagement-empty')).toBeInTheDocument();
    expect(screen.queryByRole('list')).toBeNull();
    expect(screen.queryByTestId('engagement-notes')).toBeNull();
  });
});

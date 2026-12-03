import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { videoRef } from '@/domain/view/refs';
import ja from '@/i18n/dictionaries/ja.json';

import { type ComebackVideoRow, type RisingVideoRow, RisingVideos } from './RisingVideos';

const row = (index: number): RisingVideoRow => ({
  video: videoRef(`v${index}`, `video ${index}`),
  talent: { id: 'miko', name: 'さくらみこ', color: '#FF9CB4', href: '/ja/talents/miko' },
  viewsPerDay: 1_000 * (index + 1),
});

const recent = Array.from({ length: 20 }, (_, index) => row(index));
const comebacks: ComebackVideoRow[] = [{ ...row(0), surgeRatio: 3.4, ageDays: 800 }];

const renderIt = () =>
  render(
    <RisingVideos recent={recent} comebacks={comebacks} labels={ja.activity.rising} locale="ja" />,
  );

describe('<RisingVideos />', () => {
  it('shows five rows, then up to twenty', () => {
    renderIt();
    expect(screen.getAllByTestId(/^rising-row-/)).toHaveLength(5);
    fireEvent.click(screen.getByTestId('rising-show-more'));
    expect(screen.getAllByTestId(/^rising-row-/)).toHaveLength(20);
    expect(screen.queryByTestId('rising-show-more')).not.toBeInTheDocument();
  });

  it('keeps the note that the order is against each talent’s own pace', () => {
    renderIt();
    expect(screen.getByText(ja.activity.rising.recentNote)).toBeInTheDocument();
  });

  it('names the first tab for what it lists: faster than usual, not recent (#419 review)', () => {
    renderIt();
    // The list isn't limited by upload date, so it isn't called 「最近の動画」.
    expect(screen.getByTestId('rising-tab-recent')).toHaveTextContent('いつもより伸びている');
    expect(screen.getByText(/いつもの伸び方と比べて、いま速く伸びている動画/)).toBeInTheDocument();
  });

  it('switches to the older videos, with how many times their usual pace', () => {
    renderIt();
    fireEvent.click(screen.getByTestId('rising-tab-comeback'));
    expect(screen.getByTestId('rising-tab-comeback')).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByTestId('rising-surge-v0')).toHaveTextContent('いつもの3.4倍');
    expect(screen.getByTestId('rising-row-v0')).toHaveTextContent('2年前の動画');
  });

  it('moves between the tabs with the arrow keys', () => {
    renderIt();
    fireEvent.keyDown(screen.getByTestId('rising-tab-recent'), { key: 'ArrowRight' });
    expect(screen.getByTestId('rising-tab-comeback')).toHaveFocus();
    expect(screen.getByTestId('rising-panel-comeback')).toBeInTheDocument();
  });

  it('moves to the first and last tab with Home and End (#419 review)', () => {
    renderIt();
    fireEvent.keyDown(screen.getByTestId('rising-tab-recent'), { key: 'End' });
    expect(screen.getByTestId('rising-tab-comeback')).toHaveFocus();
    expect(screen.getByTestId('rising-tab-comeback')).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(screen.getByTestId('rising-tab-comeback'), { key: 'Home' });
    expect(screen.getByTestId('rising-tab-recent')).toHaveFocus();
    expect(screen.getByTestId('rising-panel-recent')).toBeInTheDocument();
  });

  it('says a rate per day, and links titles to YouTube and names to the talent page', () => {
    renderIt();
    const first = screen.getByTestId('rising-row-v0');
    expect(first).toHaveTextContent('1,000回');
    expect(first).toHaveTextContent('1日あたり');
    expect(screen.getByTestId('rising-link-v0')).toHaveAttribute(
      'href',
      'https://www.youtube.com/watch?v=v0',
    );
    expect(screen.getAllByRole('link', { name: 'さくらみこ' })[0]).toHaveAttribute(
      'href',
      '/ja/talents/miko',
    );
  });
});

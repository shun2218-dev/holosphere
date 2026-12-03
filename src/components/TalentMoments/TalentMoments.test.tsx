import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import ja from '@/i18n/dictionaries/ja.json';

import { SUISEI_MOMENTS } from './fixtures';
import { TalentMoments } from './TalentMoments';

// `next/image` checks `remotePatterns` from next.config, which jsdom doesn't load.
vi.mock('next/image', () => ({
  __esModule: true,
  default: ({ src, alt }: { src: string; alt: string }) => (
    // biome-ignore lint/performance/noImgElement: test stub for next/image
    <img src={src} alt={alt} />
  ),
}));

const labels = ja.talentMoments;

function rows() {
  return within(screen.getByTestId('moments-list')).getAllByRole('listitem');
}

describe('<TalentMoments />', () => {
  it('shows the heading, one explanation line and the first six rows', () => {
    render(<TalentMoments moments={SUISEI_MOMENTS} labels={labels} locale="ja" />);
    expect(screen.getByRole('heading', { level: 2, name: '盛り上がった動画' })).toBeInTheDocument();
    expect(screen.getAllByText(labels.note)).toHaveLength(1);
    expect(rows()).toHaveLength(6);
    expect(screen.getByTestId('moments-show-all')).toHaveTextContent('すべて見る（8件）');
  });

  it('writes the date and the kind, and — for an undated record', () => {
    render(<TalentMoments moments={SUISEI_MOMENTS} labels={labels} locale="ja" />);
    expect(screen.getByTestId('moment-spike:hanamuke')).toHaveTextContent('2026年10月14日・MV・歌');
    fireEvent.click(screen.getByTestId('moments-show-all'));
    expect(screen.getByTestId('moment-record:like_rate')).toHaveTextContent('—・記録');
  });

  it('opens the rest in place and moves focus to the first new row', () => {
    render(<TalentMoments moments={SUISEI_MOMENTS} labels={labels} locale="ja" />);
    fireEvent.click(screen.getByTestId('moments-show-all'));
    expect(rows()).toHaveLength(8);
    expect(screen.queryByTestId('moments-show-all')).toBeNull();
    expect(document.activeElement).toBe(
      within(screen.getByTestId('moment-spike:stellar')).getByRole('link'),
    );
  });

  it('starts each filter on its first six rows again', () => {
    render(<TalentMoments moments={SUISEI_MOMENTS} labels={labels} locale="ja" />);
    fireEvent.click(screen.getByTestId('moments-show-all'));
    fireEvent.click(screen.getByRole('button', { name: '記録' }));
    fireEvent.click(screen.getByRole('button', { name: 'すべて' }));
    expect(rows()).toHaveLength(6);
    expect(screen.getByTestId('moments-show-all')).toBeInTheDocument();
  });

  it('filters with real toggle buttons', () => {
    render(<TalentMoments moments={SUISEI_MOMENTS} labels={labels} locale="ja" />);
    const group = screen.getByRole('group', { name: '種類で絞る' });
    const all = within(group).getByRole('button', { name: 'すべて' });
    const records = within(group).getByRole('button', { name: '記録' });
    expect(all).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(records);
    expect(records).toHaveAttribute('aria-pressed', 'true');
    expect(all).toHaveAttribute('aria-pressed', 'false');
    expect(rows()).toHaveLength(3);
    expect(screen.queryByTestId('moments-show-all')).toBeNull();
  });

  it('says so in one line when a filter has nothing', () => {
    const onlyMusic = SUISEI_MOMENTS.filter((m) => m.kind === 'music');
    render(<TalentMoments moments={onlyMusic} labels={labels} locale="ja" />);
    fireEvent.click(screen.getByRole('button', { name: '配信' }));
    expect(screen.getByTestId('moments-filter-empty')).toHaveTextContent(
      '「配信」は、まだありません。',
    );
    expect(screen.queryByTestId('moments-list')).toBeNull();
  });

  it('links each row to the video on YouTube in a new tab', () => {
    render(<TalentMoments moments={SUISEI_MOMENTS.slice(0, 1)} labels={labels} locale="ja" />);
    const link = within(screen.getByTestId('moment-spike:hanamuke')).getByRole('link');
    expect(link).toHaveAttribute('href', 'https://www.youtube.com/watch?v=hanamuke');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', expect.stringContaining('noopener'));
  });

  it('shows one line and no chips when there is nothing at all', () => {
    render(<TalentMoments moments={[]} labels={labels} locale="ja" />);
    expect(screen.getByTestId('talent-moments-empty')).toHaveTextContent(labels.empty);
    expect(screen.queryByRole('group')).toBeNull();
  });
});

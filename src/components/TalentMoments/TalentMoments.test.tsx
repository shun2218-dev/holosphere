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
    render(
      <TalentMoments
        moments={SUISEI_MOMENTS}
        labels={labels}
        locale="ja"
        talentName="星街すいせい"
      />,
    );
    expect(screen.getByRole('heading', { level: 2, name: '盛り上がった動画' })).toBeInTheDocument();
    expect(screen.getAllByText(labels.note)).toHaveLength(1);
    expect(rows()).toHaveLength(6);
    expect(screen.getByTestId('moments-show-all')).toHaveTextContent('すべて見る（8件）');
  });

  it('writes the date and the kind, and — for an undated record', () => {
    render(
      <TalentMoments
        moments={SUISEI_MOMENTS}
        labels={labels}
        locale="ja"
        talentName="星街すいせい"
      />,
    );
    // 15:30 UTC on 14 October is 0:30 on 15 October in Japan.
    expect(screen.getByTestId('moment-spike:hanamuke')).toHaveTextContent('2026年10月15日・MV・歌');
    fireEvent.click(screen.getByTestId('moments-show-all'));
    expect(screen.getByTestId('moment-record:engagement')).toHaveTextContent('—・記録');
  });

  it('opens the rest in place and moves focus to the first new row', () => {
    render(
      <TalentMoments
        moments={SUISEI_MOMENTS}
        labels={labels}
        locale="ja"
        talentName="星街すいせい"
      />,
    );
    fireEvent.click(screen.getByTestId('moments-show-all'));
    expect(rows()).toHaveLength(8);
    expect(screen.queryByTestId('moments-show-all')).toBeNull();
    expect(document.activeElement).toBe(
      within(screen.getByTestId('moment-spike:stellar')).getByRole('link'),
    );
  });

  it('starts each filter on its first six rows again', () => {
    render(
      <TalentMoments
        moments={SUISEI_MOMENTS}
        labels={labels}
        locale="ja"
        talentName="星街すいせい"
      />,
    );
    fireEvent.click(screen.getByTestId('moments-show-all'));
    fireEvent.click(screen.getByRole('button', { name: '記録' }));
    fireEvent.click(screen.getByRole('button', { name: 'すべて' }));
    expect(rows()).toHaveLength(6);
    expect(screen.getByTestId('moments-show-all')).toBeInTheDocument();
  });

  it('filters with real toggle buttons', () => {
    render(
      <TalentMoments
        moments={SUISEI_MOMENTS}
        labels={labels}
        locale="ja"
        talentName="星街すいせい"
      />,
    );
    const group = screen.getByRole('group', { name: '種類で絞り込む' });
    const all = within(group).getByRole('button', { name: 'すべて' });
    const records = within(group).getByRole('button', { name: '記録' });
    expect(all).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(records);
    expect(records).toHaveAttribute('aria-pressed', 'true');
    expect(all).toHaveAttribute('aria-pressed', 'false');
    // The ✓ goes with it, so the choice doesn't depend on colour (#522).
    expect(within(group).getAllByTestId('icon-check')).toHaveLength(1);
    expect(within(records).getByTestId('icon-check')).toBeInTheDocument();
    expect(rows()).toHaveLength(3);
    expect(screen.queryByTestId('moments-show-all')).toBeNull();
  });

  it('says so in one line when a filter has nothing', () => {
    const onlyMusic = SUISEI_MOMENTS.filter((m) => m.kind === 'music');
    render(
      <TalentMoments moments={onlyMusic} labels={labels} locale="ja" talentName="星街すいせい" />,
    );
    fireEvent.click(screen.getByRole('button', { name: '配信' }));
    expect(screen.getByTestId('moments-filter-empty')).toHaveTextContent(
      '「配信」は、まだありません。',
    );
    expect(screen.queryByTestId('moments-list')).toBeNull();
  });

  it('links each row to the video on YouTube in a new tab', () => {
    render(
      <TalentMoments
        moments={SUISEI_MOMENTS.slice(0, 1)}
        labels={labels}
        locale="ja"
        talentName="星街すいせい"
      />,
    );
    const link = within(screen.getByTestId('moment-spike:hanamuke')).getByRole('link');
    expect(link).toHaveAttribute('href', 'https://www.youtube.com/watch?v=hanamuke');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', expect.stringContaining('noopener'));
  });

  it('gives only record rows a share button', () => {
    render(
      <TalentMoments
        moments={SUISEI_MOMENTS}
        labels={labels}
        locale="ja"
        talentName="星街すいせい"
      />,
    );
    expect(
      screen.getByRole('button', { name: '「ビビデバ / 星街すいせい(official)」の記録を共有' }),
    ).toBeInTheDocument();
    expect(screen.queryByTestId('moment-share-spike:hanamuke')).toBeNull();
  });

  it('gives the engagement record no share button: it has no share card of its own', () => {
    render(
      <TalentMoments
        moments={SUISEI_MOMENTS}
        labels={labels}
        locale="ja"
        talentName="星街すいせい"
      />,
    );
    fireEvent.click(screen.getByTestId('moments-show-all'));
    expect(screen.getByTestId('moment-record:engagement')).toBeInTheDocument();
    expect(screen.queryByTestId('moment-share-record:engagement')).toBeNull();
  });

  it('copies the milestone link and says so when there is no share sheet', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { ...navigator, share: undefined, clipboard: { writeText } });
    render(
      <TalentMoments
        moments={SUISEI_MOMENTS}
        labels={labels}
        locale="ja"
        talentName="星街すいせい"
      />,
    );
    fireEvent.click(screen.getByTestId('moment-share-record:most_viewed_stream'));
    expect(await screen.findByText('リンクをコピーしました。')).toBeInTheDocument();
    const url = new URL(writeText.mock.calls[0][0]);
    expect(url.searchParams.get('m')).toBe('most_viewed_stream');
    expect(url.hash).toBe('#moments');
    vi.unstubAllGlobals();
  });

  it('opens the share sheet with the talent, the title and the number', async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { ...navigator, share });
    render(
      <TalentMoments
        moments={SUISEI_MOMENTS}
        labels={labels}
        locale="ja"
        talentName="星街すいせい"
      />,
    );
    fireEvent.click(screen.getByTestId('moment-share-record:most_viewed_stream'));
    await vi.waitFor(() => expect(share).toHaveBeenCalled());
    expect(share.mock.calls[0][0].text).toBe(
      '星街すいせいの記録：ビビデバ / 星街すいせい(official)（1.9億回）',
    );
    vi.unstubAllGlobals();
  });

  it('says so when the link could not be copied', async () => {
    vi.stubGlobal('navigator', {
      ...navigator,
      share: undefined,
      clipboard: { writeText: vi.fn().mockRejectedValue(new Error('denied')) },
    });
    render(
      <TalentMoments
        moments={SUISEI_MOMENTS}
        labels={labels}
        locale="ja"
        talentName="星街すいせい"
      />,
    );
    fireEvent.click(screen.getByTestId('moment-share-record:most_viewed_stream'));
    const first = await screen.findByText(labels.copyFailed);
    const area = screen.getByTestId('moment-share-status-record:most_viewed_stream');
    expect(area).toContainElement(first);
    // Not like 「リンクをコピーしました。」: the band and its icon (#528).
    expect(within(area).getByTestId('icon-warning')).toBeInTheDocument();

    // Failing again puts the same words in anew, so they are read out again.
    fireEvent.click(screen.getByTestId('moment-share-record:most_viewed_stream'));
    await vi.waitFor(() => expect(screen.getByText(labels.copyFailed)).not.toBe(first));

    // Then it works: only the quiet line.
    vi.stubGlobal('navigator', {
      ...navigator,
      share: undefined,
      clipboard: { writeText: vi.fn().mockResolvedValue(undefined) },
    });
    fireEvent.click(screen.getByTestId('moment-share-record:most_viewed_stream'));
    expect(await screen.findByText(labels.copied)).toBeInTheDocument();
    expect(screen.queryByTestId('error-band')).toBeNull();
    vi.unstubAllGlobals();
  });

  it('clears the failure when the share sheet is closed the next time', async () => {
    const failing = { writeText: vi.fn().mockRejectedValue(new Error('denied')) };
    vi.stubGlobal('navigator', { ...navigator, share: undefined, clipboard: failing });
    render(
      <TalentMoments
        moments={SUISEI_MOMENTS}
        labels={labels}
        locale="ja"
        talentName="星街すいせい"
      />,
    );
    const button = screen.getByTestId('moment-share-record:most_viewed_stream');
    fireEvent.click(button);
    await screen.findByTestId('error-band');
    const share = vi.fn().mockRejectedValue(new DOMException('', 'AbortError'));
    vi.stubGlobal('navigator', { ...navigator, share, clipboard: failing });
    fireEvent.click(button);
    await vi.waitFor(() => expect(screen.queryByTestId('error-band')).toBeNull());
    vi.unstubAllGlobals();
  });

  it('shows one line and no chips when there is nothing at all', () => {
    render(<TalentMoments moments={[]} labels={labels} locale="ja" talentName="星街すいせい" />);
    expect(screen.getByTestId('talent-moments-empty')).toHaveTextContent(labels.empty);
    expect(screen.queryByRole('group')).toBeNull();
  });
});

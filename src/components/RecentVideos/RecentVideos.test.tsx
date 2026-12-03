import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';

import { type RecentVideoItem, RecentVideos, type RecentVideosProps } from './RecentVideos';

// `next/image` validates `remotePatterns` from next.config, which the jsdom unit
// project doesn't load. These tests are about this component's own markup, so a
// plain <img> stub is enough.
vi.mock('next/image', () => ({
  __esModule: true,
  default: ({ src, alt }: { src: string; alt: string }) => (
    // biome-ignore lint/performance/noImgElement: test stub for next/image
    <img src={src} alt={alt} />
  ),
}));

const video = (overrides: Partial<RecentVideoItem> = {}): RecentVideoItem => ({
  id: 'abc123',
  title: 'A stream title',
  startedAt: '2026-06-14T12:00:00.000Z',
  durationMin: 127,
  tags: ['game'],
  ...overrides,
});

const renderJa = (videos: RecentVideoItem[], props: Partial<RecentVideosProps> = {}) =>
  render(
    <RecentVideos
      videos={videos}
      headingId="recent-heading"
      labels={ja.talent.recentVideos}
      categoryLabels={ja.categoryTrends.chart.categories}
      locale="ja"
      today="2026-12-03"
      {...props}
    />,
  );

describe('<RecentVideos />', () => {
  it('links each video to YouTube in a new tab, safely', () => {
    renderJa([video()]);
    const link = screen.getByTestId('recent-video-abc123');
    expect(link).toHaveAttribute('href', 'https://www.youtube.com/watch?v=abc123');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', expect.stringContaining('noopener'));
    // Named by what it shows, so the kind, date and length are read out too.
    expect(link).toHaveAccessibleName(/^A stream title\s*ゲーム・6月14日・2時間7分$/);
  });

  it('says the kind in Japanese, the date in Japan and the length', () => {
    // 15:30 UTC is already the next day in Japan.
    renderJa([video({ startedAt: '2026-10-24T15:30:00.000Z', tags: ['singing_stream'] })]);
    const meta = screen.getByTestId('recent-video-abc123').lastElementChild;
    expect(meta).toHaveTextContent(/^歌枠・10月25日・2時間7分$/);
    expect(screen.getByText('10月25日').closest('time')).toHaveAttribute(
      'datetime',
      '2026-10-24T15:30:00.000Z',
    );
  });

  it('adds the year only to videos from before this year in Japan', () => {
    renderJa(
      [
        video({ id: 'new', startedAt: '2026-01-02T03:00:00.000Z' }),
        // 1 January in Japan, still 31 December in UTC.
        video({ id: 'new-year', startedAt: '2025-12-31T16:00:00.000Z' }),
        video({ id: 'old', startedAt: '2025-12-30T03:00:00.000Z' }),
      ],
      { today: '2026-01-05' },
    );
    expect(screen.getByTestId('recent-video-new')).toHaveTextContent('1月2日');
    expect(screen.getByTestId('recent-video-new')).not.toHaveTextContent('2026年');
    expect(screen.getByTestId('recent-video-new-year')).toHaveTextContent('・1月1日・');
    expect(screen.getByTestId('recent-video-old')).toHaveTextContent('2025年12月30日');
  });

  it('dates every video with its year when none is from this year', () => {
    // Someone who hasn't posted for a while: their newest video is from 2024.
    renderJa([
      video({ id: 'a', startedAt: '2024-03-04T03:00:00.000Z' }),
      video({ id: 'b', startedAt: '2024-02-01T03:00:00.000Z' }),
    ]);
    expect(screen.getByTestId('recent-video-a')).toHaveTextContent('2024年3月4日');
    expect(screen.getByTestId('recent-video-b')).toHaveTextContent('2024年2月1日');
  });

  it('leaves out a length that isn’t known', () => {
    renderJa([video({ durationMin: 0, tags: ['shorts'] })]);
    expect(screen.getByTestId('recent-video-abc123').lastElementChild).toHaveTextContent(
      /^Shorts・6月14日$/,
    );
  });

  it('falls back to その他 when no tag is a known kind', () => {
    renderJa([video({ tags: ['not-a-category'] })]);
    expect(screen.getByTestId('recent-video-abc123')).toHaveTextContent('その他・');
  });

  it('uses the English names and separator in English', () => {
    render(
      <RecentVideos
        videos={[video()]}
        headingId="h"
        labels={en.talent.recentVideos}
        categoryLabels={en.categoryTrends.chart.categories}
        locale="en"
        today="2026-12-03"
      />,
    );
    expect(screen.getByTestId('recent-video-abc123').lastElementChild).toHaveTextContent(
      /^Game · Jun 14 · 2h 7m$/,
    );
  });

  it('shows six at most, and only four on phones', () => {
    renderJa(Array.from({ length: 8 }, (_, i) => video({ id: `v${i}` })));
    const items = screen.getAllByRole('listitem');
    expect(items).toHaveLength(6);
    expect(items.slice(0, 4).every((item) => !item.classList.contains('hidden'))).toBe(true);
    expect(items.slice(4).every((item) => item.classList.contains('hidden'))).toBe(true);
  });

  it('names the heading with the given id', () => {
    renderJa([video()]);
    expect(screen.getByRole('heading', { level: 2, name: '最近の動画' })).toHaveAttribute(
      'id',
      'recent-heading',
    );
  });

  it('carries no view counts — this is "what is new", not a ranking', () => {
    const { container } = renderJa([video({ id: 'a' }), video({ id: 'b' })]);
    expect(container.textContent).not.toMatch(/views|再生/i);
  });

  it('says so in one line when there is nothing yet', () => {
    renderJa([]);
    expect(screen.getByTestId('recent-videos-empty')).toHaveTextContent(
      'まだアップロードが記録されていません。',
    );
    expect(screen.queryByTestId('recent-videos')).toBeNull();
  });
});

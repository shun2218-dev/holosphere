import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { type RecentVideoItem, RecentVideos } from './RecentVideos';

// `next/image` validates `remotePatterns` from next.config, which the jsdom unit
// project doesn't load — rendering a real i.ytimg.com thumbnail throws there. The
// thumbnail's own behavior (URL derivation + onError fallback) is covered by
// `MusicThumbnail`'s stories in the browser project; these tests are about this
// component's own markup, so a plain <img> stub is enough.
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

describe('<RecentVideos />', () => {
  it('links each card to YouTube in a new tab, safely', () => {
    render(<RecentVideos videos={[video()]} />);
    const link = screen.getByTestId('recent-video-abc123');
    expect(link).toHaveAttribute('href', 'https://www.youtube.com/watch?v=abc123');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', expect.stringContaining('noopener'));
  });

  it('names the link for assistive tech using the title', () => {
    render(<RecentVideos videos={[video({ title: 'Karaoke night' })]} />);
    expect(screen.getByLabelText(/Karaoke night/)).toBeInTheDocument();
  });

  it('shows the category, date and duration', () => {
    render(<RecentVideos videos={[video()]} />);
    expect(screen.getByText('Game')).toBeInTheDocument();
    expect(screen.getByText('2h 7m')).toBeInTheDocument();
    const time = screen.getByText(/2026/).closest('time');
    expect(time).toHaveAttribute('datetime', '2026-06-14T12:00:00.000Z');
  });

  it('falls back to `Other` when no tag is a known category', () => {
    render(<RecentVideos videos={[video({ tags: ['not-a-category'] })]} />);
    expect(screen.getByText('Other')).toBeInTheDocument();
  });

  it('renders the empty state instead of a hollow grid', () => {
    render(<RecentVideos videos={[]} />);
    expect(screen.getByTestId('recent-videos-empty')).toBeInTheDocument();
    expect(screen.queryByTestId('recent-videos')).toBeNull();
  });

  it('carries no view counts — this is "what is new", not a ranking', () => {
    const { container } = render(
      <RecentVideos videos={[video({ id: 'a' }), video({ id: 'b' })]} />,
    );
    expect(container.textContent).not.toMatch(/views|再生/i);
    // No ordinal numbering either.
    expect(container.textContent).not.toMatch(/^\s*1\./);
  });

  it('renders one card per video, keyed by id', () => {
    render(<RecentVideos videos={[video({ id: 'a' }), video({ id: 'b' }), video({ id: 'c' })]} />);
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
  });
});

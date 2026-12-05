import { describe, expect, it } from 'vitest';

import { shownSongVideos } from './SongVideos';

const videos = Array.from({ length: 20 }, (_, index) => `v${index}`);

describe('shownSongVideos', () => {
  it('shows the first 14 when the rest are behind a link', () => {
    expect(shownSongVideos(videos, '/ja/music?q=x')).toEqual(videos.slice(0, 14));
  });

  it('shows every video when there is no link to the rest', () => {
    expect(shownSongVideos(videos, null)).toEqual(videos);
  });

  it('shows a short list whole either way', () => {
    expect(shownSongVideos(videos.slice(0, 3), '/ja/music?q=x')).toEqual(videos.slice(0, 3));
  });
});

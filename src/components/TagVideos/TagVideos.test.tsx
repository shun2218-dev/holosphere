import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { talentRef, videoRef } from '@/domain/view/refs';
import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';

import { type TagVideoItem, TagVideos } from './TagVideos';

const sora = talentRef('tokino-sora', { name: 'ときのそら' }, '/ja/talents/tokino-sora');
const videos = (count: number, patch: Partial<TagVideoItem> = {}): TagVideoItem[] =>
  Array.from({ length: count }, (_, index) => ({
    ...videoRef(`v${index}`, `Video ${index}`),
    talent: sora,
    startedAt: '2026-10-22T03:00:00.000Z',
    durationMin: 76,
    ...patch,
  }));
const show = (items: TagVideoItem[]) =>
  render(<TagVideos videos={items} locale="ja" labels={ja.tag.videos} />);

describe('<TagVideos />', () => {
  it.each([
    [1, 1],
    [2, 2],
    [3, 3],
    [4, 4],
    [5, 3],
    [24, 3],
  ])('shows %d videos in order, %d of them large', (count, large) => {
    show(videos(count));
    const links = screen.getAllByTestId(/^tag-video-link-/);
    expect(links.map((link) => link.textContent)).toEqual(videos(count).map(({ title }) => title));
    expect(screen.getByTestId('tag-videos-large').children).toHaveLength(large);
    const rest = screen.queryByTestId('tag-videos-rest');
    expect(rest?.children.length ?? 0).toBe(count - large);
  });

  it.each([
    5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 24,
  ])('fills every row of three and of four with %d videos', (count) => {
    show(videos(count));
    const cards = [...screen.getByTestId('tag-videos-rest').children];
    for (const [columns, span] of [
      [3, /(?:^| )md:max-lg:col-span-(\d)/],
      [4, /(?:^| )lg:col-span-(\d)/],
    ] as const) {
      const cells = cards.reduce(
        (sum, card) => sum + Number(span.exec(card.className)?.[1] ?? 1),
        0,
      );
      expect(cells % columns).toBe(0);
      // The text goes beside the picture of exactly the cards that span.
      const spanning = cards.filter((card) => span.test(card.className));
      expect(spanning).toEqual((count - 3) % columns === 0 ? [] : [cards.at(-1)]);
    }
  });

  it('opens each video on YouTube, named only by its title', () => {
    show(videos(1));
    const link = screen.getByRole('link', { name: 'Video 0' });
    expect(link).toHaveAttribute('href', 'https://www.youtube.com/watch?v=v0');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    expect(link.querySelector('img')).toHaveAttribute('alt', '');
    expect(screen.getByText('2026年10月22日、1時間16分')).toBeInTheDocument();
  });

  it('loads only the first two pictures early, and small files for phones', () => {
    const { container } = show(videos(24));
    const images = [...container.querySelectorAll('img')];
    expect(images.map((img) => img.getAttribute('loading'))).toEqual([
      'eager',
      'eager',
      ...new Array(22).fill('lazy'),
    ]);
    // `src` is the phone's file. Wider screens use the `<source>`.
    const filesOf = (elements: Element[], attribute: string) =>
      elements.map((element) => element.getAttribute(attribute)?.split('/').pop());
    expect(filesOf(images, 'src')).toEqual([
      ...new Array(3).fill('sddefault.webp'),
      ...new Array(21).fill('mqdefault.jpg'),
    ]);
    expect(filesOf([...container.querySelectorAll('source')], 'srcset')).toEqual([
      ...new Array(3).fill('maxresdefault.webp'),
      ...new Array(21).fill('sddefault.webp'),
    ]);
  });

  it('links to a talent only if they have a page', () => {
    show([...videos(1), ...videos(1, { ...videoRef('x', 'X'), talent: talentRef('no-page') })]);
    expect(screen.getByRole('link', { name: 'ときのそら' })).toHaveAttribute(
      'href',
      '/ja/talents/tokino-sora',
    );
    expect(screen.getByText('no-page').closest('a')).toBeNull();
  });

  it('shows an unknown length as a dash, never as 0', () => {
    render(<TagVideos videos={videos(1, { durationMin: 0 })} locale="en" labels={en.tag.videos} />);
    const card = within(screen.getByTestId('tag-video-v0'));
    expect(card.getByText('—')).toHaveAttribute('aria-hidden', 'true');
    expect(card.getByText('length unknown')).toHaveClass('sr-only');
    expect(screen.getByTestId('tag-video-v0')).not.toHaveTextContent('0m');
  });
});

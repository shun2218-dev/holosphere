import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { talentRef, videoRef } from '@/domain/view/refs';
import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';

import { type TagVideoItem, TagVideos } from './TagVideos';

/** Noon on this machine, since the page also shows its date in the machine's time zone. */
const STARTED = new Date(2026, 9, 22, 12).toISOString();
const sora = talentRef('tokino-sora', { name: 'ときのそら' }, '/ja/talents/tokino-sora');
const videos = (count: number, patch: Partial<TagVideoItem> = {}): TagVideoItem[] =>
  Array.from({ length: count }, (_, index) => ({
    ...videoRef(`v${index}`, `Video ${index}`),
    talent: sora,
    startedAt: STARTED,
    durationMin: 76,
    ...patch,
  }));
const show = (items: TagVideoItem[]) =>
  render(<TagVideos videos={items} locale="ja" labels={ja.tag.videos} empty={ja.tag.empty} />);

describe('<TagVideos />', () => {
  it.each([
    [1, 1],
    [2, 2],
    [3, 3],
    [4, 4],
    [5, 3],
    [8, 3],
    [24, 3],
    [27, 3],
  ])('shows %d videos in order, %d of them large', (count, large) => {
    show(videos(count));
    const links = screen.getAllByTestId(/^tag-video-link-/);
    expect(links.map((link) => link.textContent)).toEqual(videos(count).map(({ title }) => title));
    expect(screen.getByTestId('tag-videos-large').children).toHaveLength(large);
    const rest = screen.queryByTestId('tag-videos-rest');
    expect(rest?.children.length ?? 0).toBe(count - large);
  });

  it.each([5, 8, 24, 27])('lays out every card after the large ones the same, of %d', (count) => {
    show(videos(count));
    const cards = [...screen.getByTestId('tag-videos-rest').children];
    for (const card of cards) {
      expect(card.className).toBe(cards[0].className);
      expect(card.className).not.toContain('col-span');
      expect(card).not.toHaveAttribute('style');
      expect(card.firstElementChild?.className).toBe(cards[0].firstElementChild?.className);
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
    const { container } = show(videos(27));
    const images = [...container.querySelectorAll('img')];
    expect(images.map((img) => img.getAttribute('loading'))).toEqual([
      'eager',
      'eager',
      ...new Array(25).fill('lazy'),
    ]);
    // `src` is the phone's file. Wider screens use the `<source>`.
    const filesOf = (elements: Element[], attribute: string) =>
      elements.map((element) => element.getAttribute(attribute)?.split('/').pop());
    expect(filesOf(images, 'src')).toEqual([
      ...new Array(3).fill('sddefault.webp'),
      ...new Array(24).fill('mqdefault.jpg'),
    ]);
    expect(filesOf([...container.querySelectorAll('source')], 'srcset')).toEqual([
      ...new Array(3).fill('maxresdefault.webp'),
      ...new Array(24).fill('sddefault.webp'),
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
    render(
      <TagVideos
        videos={videos(1, { durationMin: 0 })}
        locale="en"
        labels={en.tag.videos}
        empty={en.tag.empty}
      />,
    );
    const card = within(screen.getByTestId('tag-video-v0'));
    expect(card.getByText('—')).toHaveAttribute('aria-hidden', 'true');
    expect(card.getByText('length unknown')).toHaveClass('sr-only');
    expect(screen.getByTestId('tag-video-v0')).not.toHaveTextContent('0m');
  });
});

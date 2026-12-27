import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { talentRef } from '@/domain/view/refs';
import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';

import { type TagTalentItem, TagTalents } from './TagTalents';

/** The counts go up, so sorting by them would turn the list around. */
const talents = (count: number): TagTalentItem[] =>
  Array.from({ length: count }, (_, index) => ({
    ...talentRef(`t${index}`, { name: `Talent ${index}` }, `/ja/talents/t${index}`),
    streamCount: index + 1,
  }));
const inJapanese = { locale: 'ja', labels: ja.tag.talents } as const;
const inEnglish = { locale: 'en', labels: en.tag.talents } as const;

describe('<TagTalents />', () => {
  it('keeps the order it is given, whatever the counts', () => {
    const { container } = render(<TagTalents talents={talents(73)} {...inJapanese} />);
    const links = [...container.querySelectorAll('a')];
    expect(links.map((link) => link.getAttribute('href'))).toEqual(
      talents(73).map(({ href }) => href),
    );
    expect(container.querySelector('ol')).toBeNull();
  });

  it('shows 20, and the rest behind a button', () => {
    render(<TagTalents talents={talents(73)} {...inJapanese} />);
    expect(screen.getByRole('heading')).toHaveTextContent('配信したタレント 73人');
    expect(screen.getByTestId('tag-talent-list').children).toHaveLength(20);
    const more = screen.getByTestId('tag-talents-more');
    expect(more).not.toHaveAttribute('open');
    expect(within(more).getByText('残りの53人を見る')).toBeInTheDocument();
    expect(within(more).getByTestId('tag-talent-rest').children).toHaveLength(53);
  });

  it('needs no button for 20 or fewer', () => {
    for (const count of [1, 20]) {
      const { unmount } = render(<TagTalents talents={talents(count)} {...inJapanese} />);
      expect(screen.getAllByRole('link')).toHaveLength(count);
      expect(screen.queryByTestId('tag-talents-more')).toBeNull();
      unmount();
    }
  });

  it('writes one and several in English', () => {
    const { unmount } = render(<TagTalents talents={talents(1)} {...inEnglish} />);
    expect(screen.getByRole('heading')).toHaveTextContent(/^Streamed by 1 talent$/);
    expect(screen.getByRole('link')).toHaveAccessibleName('Talent 0 1 stream');
    unmount();

    render(<TagTalents talents={talents(21)} {...inEnglish} />);
    expect(screen.getByRole('heading')).toHaveTextContent(/^Streamed by 21 talents$/);
    expect(screen.getByRole('link', { name: 'Talent 1 2 streams' })).toBeInTheDocument();
    expect(screen.getByText('Show 1 more talent')).toBeInTheDocument();
  });

  it.each([
    [
      inJapanese,
      '順位ではありません。タレント一覧に掲載していない配信者は、含めていません。',
      '2人',
    ],
    [
      inEnglish,
      'This is not a ranking. Hosts who aren’t on the Talents page aren’t included.',
      '2 talents',
    ],
  ])('says when other hosts are left out, and counts only talents', (language, note, count) => {
    const { unmount } = render(<TagTalents talents={talents(2)} hasOtherHosts {...language} />);
    expect(screen.getByTestId('tag-talents')).toHaveTextContent(note);
    expect(screen.getByRole('heading')).toHaveTextContent(count);
    unmount();

    render(<TagTalents talents={talents(2)} {...language} />);
    expect(screen.getByTestId('tag-talents')).not.toHaveTextContent(
      language.labels.otherHosts.trim(),
    );
  });

  it('shows someone without a page as plain text', () => {
    render(<TagTalents talents={[{ ...talentRef('no-page'), streamCount: 2 }]} {...inJapanese} />);
    expect(screen.getByText('no-page')).toBeInTheDocument();
    expect(screen.queryByRole('link')).toBeNull();
  });
});

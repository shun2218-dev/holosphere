import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { TalentCard, type TalentCardData, type TalentCardProps } from './TalentCard';

const TALENT: TalentCardData = {
  id: 'pekora',
  name: 'Usada Pekora',
  generation: 'JP Gen 3',
  color: '#88D2FF',
};
const PICTURE = { videoId: 'qY3i8L-YmPU', crop: { x: 206, y: 0, width: 432, squareY: 29 } };

const renderCard = (props: Partial<TalentCardProps> = {}) =>
  render(<TalentCard talent={TALENT} href="/en/talents/pekora" {...props} />);

describe('<TalentCard />', () => {
  it('is one link, read as the name and the generation', () => {
    renderCard({ picture: PICTURE });
    expect(screen.getAllByRole('link')).toHaveLength(1);
    expect(screen.getByRole('link', { name: 'Usada Pekora JP Gen 3' })).toHaveAttribute(
      'href',
      '/en/talents/pekora',
    );
  });

  it("doesn't repeat the name for the picture", () => {
    const { container } = renderCard({ picture: PICTURE });
    expect(container.querySelector('img')).toHaveAttribute('alt', '');
  });

  it('loads the picture early only when asked to', () => {
    const { container, unmount } = renderCard({ picture: PICTURE });
    expect(container.querySelector('img')).toHaveAttribute('loading', 'lazy');
    unmount();
    const eager = renderCard({ picture: PICTURE, eager: true });
    expect(eager.container.querySelector('img')).toHaveAttribute('loading', 'eager');
  });

  it('shows only their colour without a picture', () => {
    const { container } = renderCard();
    expect(screen.getByTestId('talent-colour-panel')).toBeEmptyDOMElement();
    expect(container.querySelector('img')).toBeNull();
  });

  it('shows the same when no file of the picture loads', () => {
    const { container } = renderCard({ picture: PICTURE });
    for (let img = container.querySelector('img'); img; img = container.querySelector('img')) {
      fireEvent.error(img);
    }
    expect(screen.getByTestId('talent-colour-panel')).toBeInTheDocument();
    expect(screen.queryByTestId('music-thumbnail-fallback')).toBeNull();
  });

  it('lightens the name until it can be read', () => {
    renderCard({ talent: { ...TALENT, name: 'Sora', color: '#245EFF' } });
    expect(screen.getByText('Sora')).toHaveStyle({ color: '#96b8fe' });
  });

  it('keeps the site colours when the colour is malformed', () => {
    renderCard({ talent: { ...TALENT, name: 'Sora', color: 'oops' } });
    expect(screen.getByText('Sora').getAttribute('style')).toBeNull();
    expect(screen.getByTestId('talent-colour-panel')).toBeInTheDocument();
  });

  it('can break a name only after 「・」, and makes a long part a little smaller', () => {
    const { container } = renderCard({
      talent: { ...TALENT, name: 'アイラニ・イオフィフティーン' },
    });
    const name = container.querySelector('wbr')?.parentElement;
    expect(name?.innerHTML).toBe('アイラニ・<wbr>イオフィフティーン');
    expect(name).toHaveClass('text-[min(15px,3.8vw)]');
  });

  it.each([
    ['アソビ★まわり隊！', 'アソビ★<wbr>まわり隊！'],
    ['ASOBI★MAWARI-TAI!', 'ASOBI★<wbr>MAWARI-TAI!'],
    ['FLOW GLOW', 'FLOW GLOW'],
  ])('can break the generation %s after 「★」, and anywhere only if it must', (generation, html) => {
    renderCard({ talent: { ...TALENT, generation } });
    const label = screen.getByRole('link').lastElementChild?.lastElementChild;
    expect(label?.innerHTML).toBe(html);
    expect(label).toHaveClass('break-keep', '[overflow-wrap:anywhere]');
  });

  it('makes a part of seven letters smaller only below 360px', () => {
    const { container } = renderCard({ talent: { ...TALENT, name: 'アキ・ローゼンタール' } });
    const name = container.querySelector('wbr')?.parentElement;
    expect(name).toHaveClass('text-base', 'max-[360px]:text-[13px]');
  });

  it("doesn't shrink other names", () => {
    renderCard({ talent: { ...TALENT, name: 'ラプラス・ダークネス' } });
    const name = screen.getByText('ラプラス・ダークネス');
    expect(name).toHaveClass('text-base');
    expect(name).not.toHaveClass('max-[360px]:text-[13px]');
  });

  it('shows no number: the list is not a ranking', () => {
    const { container } = renderCard({ talent: { ...TALENT, generation: 'JP holoX' } });
    expect(container.textContent).not.toMatch(/\d/);
  });
});

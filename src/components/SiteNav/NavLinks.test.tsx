import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { NavLinks } from './NavLinks';

const labels = { talents: 'Talents', music: 'Music', lives: 'Lives' };
const at = (pathname: string) => render(<NavLinks lang="en" labels={labels} pathname={pathname} />);
const current = () =>
  screen
    .getAllByRole('link')
    .filter((link) => link.getAttribute('aria-current') === 'page')
    .map((link) => link.textContent);

describe('NavLinks', () => {
  it('has Music, Talents and Lives, in that order; Tags is in the menu (#636)', () => {
    at('/en');
    expect(
      screen.getAllByRole('link').map((link) => [link.textContent, link.getAttribute('href')]),
    ).toEqual([
      ['Music', '/en/music'],
      ['Talents', '/en/talents'],
      ['Lives', '/en/lives'],
    ]);
  });

  it('shows English on the Japanese site too, and reads out both words (#650)', () => {
    const japanese = { talents: 'タレント', music: '楽曲', lives: 'ライブ' };
    render(<NavLinks lang="ja" labels={japanese} pathname="/ja" />);
    for (const [english, word] of [
      ['Music', '楽曲'],
      ['Talents', 'タレント'],
      ['Lives', 'ライブ'],
    ]) {
      expect(screen.getByRole('link', { name: `${english} ${word}` })).toBeInTheDocument();
      expect(screen.getByText(english)).toHaveAttribute('lang', 'en');
      expect(screen.getByText(word)).toHaveClass('sr-only');
    }
  });

  it.each([
    ['/en', []],
    ['/en/tags', []],
    ['/en/music', ['Music']],
    ['/en/music/songs/%E3%83%95%E3%82%A9%E3%83%8B%E3%82%A4', ['Music']],
    ['/en/talents', ['Talents']],
    ['/en/talents/fubuki', ['Talents']],
    ['/en/lives/8th-fes', ['Lives']],
  ])('at %s, marks %j', (pathname, marked) => {
    at(pathname);
    expect(current()).toEqual(marked);
  });
});

import { render, screen } from '@testing-library/react';
import { Activity } from 'react';
import { describe, expect, it } from 'vitest';

import { talentTheme } from '@/domain/talent/talent-theme';

import { TalentTheme } from './TalentTheme';

const accent = () =>
  getComputedStyle(document.documentElement).getPropertyValue('--hs-accent').trim();
const styles = () => screen.queryAllByTestId('talent-theme') as HTMLStyleElement[];
const MIKO = talentTheme('#FF8FDF');
const NERISSA = talentTheme('#2233FB');

describe('TalentTheme', () => {
  it('colours the whole document, then puts it back', () => {
    const { unmount } = render(<TalentTheme theme={MIKO}>page</TalentTheme>);
    expect(accent()).toBe('#ff8fdf');
    expect(styles()[0]).toHaveTextContent('--hs-page:#331e39');
    unmount();
    expect(accent()).toBe('');
  });

  it('is switched off while Next keeps the page hidden', () => {
    const page = (mode: 'visible' | 'hidden') => (
      <Activity mode={mode}>
        <TalentTheme theme={MIKO}>page</TalentTheme>
      </Activity>
    );
    const { rerender } = render(page('visible'));
    expect(styles()[0].media).toBe('');
    rerender(page('hidden'));
    expect(styles()[0].media).toBe('not all');
    rerender(page('visible'));
    expect(styles()[0].media).toBe('');
  });

  it("leaves only the shown talent's colours on when going from one to another", () => {
    const pages = (shown: 'miko' | 'nerissa') => (
      <>
        <Activity mode={shown === 'miko' ? 'visible' : 'hidden'}>
          <TalentTheme theme={MIKO}>miko</TalentTheme>
        </Activity>
        <Activity mode={shown === 'nerissa' ? 'visible' : 'hidden'}>
          <TalentTheme theme={NERISSA}>nerissa</TalentTheme>
        </Activity>
      </>
    );
    const on = () =>
      styles()
        .filter((style) => style.media === '')
        .map((style) => style.textContent);
    const { rerender } = render(pages('miko'));
    rerender(pages('nerissa'));
    expect(on()).toEqual([expect.stringContaining('--hs-accent:#80a3fc')]);
    rerender(pages('miko'));
    expect(on()).toEqual([expect.stringContaining('--hs-accent:#ff8fdf')]);
  });

  it('follows a change of theme in place', () => {
    const { rerender } = render(<TalentTheme theme={MIKO}>page</TalentTheme>);
    rerender(<TalentTheme theme={NERISSA}>page</TalentTheme>);
    expect(accent()).toBe('#80a3fc');
  });

  it('keeps the site colours without a theme', () => {
    render(<TalentTheme theme={null}>page</TalentTheme>);
    expect(accent()).toBe('');
    expect(styles()).toHaveLength(0);
  });
});

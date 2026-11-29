import { render, screen } from '@testing-library/react';
import { Activity } from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

import { talentTheme } from '@/domain/talent/talent-theme';

import { TalentTheme } from './TalentTheme';

const accent = () =>
  getComputedStyle(document.documentElement).getPropertyValue('--hs-accent').trim();
const styles = () => screen.queryAllByTestId('talent-theme') as HTMLStyleElement[];
/** The themes switched on. jsdom ignores `media`, so the story checks the real colours. */
const on = () =>
  styles()
    .filter((style) => style.media === '')
    .map((style) => /--hs-accent:(#\w+)/.exec(style.textContent ?? '')?.[1]);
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
    const { rerender } = render(pages('miko'));
    rerender(pages('nerissa'));
    expect(on()).toEqual(['#80a3fc']);
    rerender(pages('miko'));
    expect(on()).toEqual(['#ff8fdf']);
  });

  // Someone can leave before a talent's page has loaded. Next then adds it hidden,
  // so nothing has ever run for it.
  it.each([
    ['a talent', MIKO, ['#ff8fdf']],
    ['a page without a theme', null, []],
  ])('never applies to %s while its own page has only been hidden', (_, shown, expected) => {
    const pages = (late: 'visible' | 'hidden') => (
      <>
        <Activity mode={late === 'hidden' ? 'visible' : 'hidden'}>
          <TalentTheme theme={shown}>shown</TalentTheme>
        </Activity>
        <Activity mode={late}>
          <TalentTheme theme={NERISSA}>late</TalentTheme>
        </Activity>
      </>
    );
    const { rerender } = render(pages('hidden'));
    // It must be in the document, or this checks nothing.
    const late = styles().find((style) => style.textContent?.includes('#80a3fc'));
    expect(late).toBeDefined();
    expect(on()).toEqual(expected);
    expect(late?.media).toBe('not all');

    rerender(pages('visible'));
    expect(late?.media).toBe('');
    rerender(pages('hidden'));
    expect(late?.media).toBe('not all');
  });

  it("is on in the server's HTML, and hydrates without a mismatch", () => {
    const page = <TalentTheme theme={MIKO}>page</TalentTheme>;
    const container = document.createElement('div');
    container.innerHTML = renderToString(page);
    document.body.append(container);
    expect(styles()[0]).not.toHaveAttribute('media');
    expect(accent()).toBe('#ff8fdf');

    const onRecoverableError = vi.fn();
    const onError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { rerender } = render(page, { container, hydrate: true, onRecoverableError });
    expect(accent()).toBe('#ff8fdf');
    // Rendering it again must not switch it off.
    rerender(<TalentTheme theme={MIKO}>again</TalentTheme>);
    expect(styles()[0].media).toBe('');
    expect(onRecoverableError).not.toHaveBeenCalled();
    expect(onError).not.toHaveBeenCalled();
    onError.mockRestore();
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

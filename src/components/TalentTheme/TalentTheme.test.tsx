import { render, screen } from '@testing-library/react';
import { Activity, type ReactElement } from 'react';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { talentTheme } from '@/domain/talent/talent-theme';

const nav = vi.hoisted(() => ({ pathname: '/' }));
vi.mock('next/navigation', () => ({ usePathname: () => nav.pathname }));

import { TalentTheme, TalentThemeGuard } from './TalentTheme';

const accent = () =>
  getComputedStyle(document.documentElement).getPropertyValue('--hs-accent').trim();
const styles = () => screen.queryAllByTestId('talent-theme') as HTMLStyleElement[];
/** The themes switched on. jsdom ignores `media`, so the story checks the real colours. */
const on = () =>
  styles()
    .filter((style) => style.media === '')
    .map((style) => /--hs-accent:(#\w+)/.exec(style.textContent ?? '')?.[1]);
const MIKO = talentTheme('#FF9CB4');
const NERISSA = talentTheme('#2233FB');

describe('TalentTheme', () => {
  it('colours the whole document, then puts it back', () => {
    const { unmount } = render(<TalentTheme theme={MIKO}>page</TalentTheme>);
    expect(accent()).toBe('#ff9cb4');
    expect(styles()[0]).toHaveTextContent('--hs-page:#322130');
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
    expect(on()).toEqual(['#ff9cb4']);
  });

  // Someone can leave before a talent's page has loaded. Next then adds it hidden,
  // so nothing has ever run for it.
  it.each([
    ['a talent', MIKO, ['#ff9cb4']],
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
    expect(accent()).toBe('#ff9cb4');

    const onRecoverableError = vi.fn();
    const onError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { rerender } = render(page, { container, hydrate: true, onRecoverableError });
    expect(accent()).toBe('#ff9cb4');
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

  it("gives a pair's page a gradient, switched off with the rest while hidden", () => {
    const gradient = { from: '#322130', to: '#122157' };
    const page = (mode: 'visible' | 'hidden') => (
      <Activity mode={mode}>
        <TalentTheme theme={MIKO} gradient={gradient}>
          page
        </TalentTheme>
      </Activity>
    );
    const { rerender } = render(page('visible'));
    expect(styles()).toHaveLength(1);
    expect(styles()[0].textContent).toContain(
      'html::before{content:"";position:fixed;inset:0;z-index:-1;pointer-events:none;background:linear-gradient(135deg,#322130,#122157);',
    );
    expect(styles()[0].textContent).toContain('linear-gradient(135deg in oklab,#322130,#122157)');
    rerender(page('hidden'));
    expect(styles()[0].media).toBe('not all');
  });

  it('leaves out a gradient that isn’t two #rrggbb colours', () => {
    render(
      <TalentTheme theme={MIKO} gradient={{ from: 'red;}body{x:y', to: '#122157' }}>
        page
      </TalentTheme>,
    );
    expect(styles()[0].textContent).not.toContain('gradient');
  });

  it('keeps the site colours without a theme', () => {
    render(<TalentTheme theme={null}>page</TalentTheme>);
    expect(accent()).toBe('');
    expect(styles()).toHaveLength(0);
  });
});

// Someone can leave a page after its HTML is shown but before React has hydrated it
// (#305). Its `<style>` came in the server's HTML, so nothing in the page can switch
// it off yet.
describe('TalentThemeGuard', () => {
  const loadedAt = window.location.pathname;

  /** Next moves to `path`: the document's URL first, then the path React reads. */
  const goTo = (path: string, rerender: (ui: ReactElement) => void, ui: () => ReactElement) => {
    window.history.pushState(null, '', path);
    nav.pathname = path;
    rerender(ui());
  };

  /** A talent's page as the server sent it, before React has hydrated it. */
  const serverPage = () => {
    const container = document.createElement('div');
    container.innerHTML = renderToString(<TalentTheme theme={MIKO}>page</TalentTheme>);
    document.body.append(container);
    return styles()[0];
  };

  afterEach(() => {
    window.history.pushState(null, '', loadedAt);
    nav.pathname = loadedAt;
    document.body.innerHTML = '';
  });

  it('leaves the colours of the page the document loaded with', () => {
    const style = serverPage();
    render(<TalentThemeGuard />);
    expect(style).not.toHaveAttribute('media');
    expect(accent()).toBe('#ff9cb4');
  });

  it("switches off the server's colours on leaving before hydration, and on again on coming back", () => {
    const style = serverPage();
    const guard = () => <TalentThemeGuard />;
    const { rerender } = render(guard());
    goTo('/en/music', rerender, guard);
    expect(style.media).toBe('not all');

    goTo('/en/talents', rerender, guard);
    expect(style.media).toBe('not all');

    goTo(loadedAt, rerender, guard);
    expect(style).not.toHaveAttribute('media');
  });

  it('switches them off again on leaving a second time before hydration', () => {
    const style = serverPage();
    const guard = () => <TalentThemeGuard />;
    const { rerender } = render(guard());
    goTo('/en/music', rerender, guard);
    goTo(loadedAt, rerender, guard);
    expect(style).not.toHaveAttribute('media');

    goTo('/en/talents', rerender, guard);
    expect(style.media).toBe('not all');
  });

  it('leaves the colours of a page React has hydrated to that page', () => {
    const page = (mode: 'visible' | 'hidden') => (
      <>
        <TalentThemeGuard />
        <Activity mode={mode}>
          <TalentTheme theme={NERISSA}>shown</TalentTheme>
        </Activity>
      </>
    );
    const { rerender } = render(page('visible'));
    // Shown, at another path than the document loaded with: React knows it is shown.
    goTo('/en/talents/nerissa', rerender, () => page('visible'));
    expect(on()).toEqual(['#80a3fc']);
    rerender(page('hidden'));
    expect(on()).toEqual([]);
  });
});

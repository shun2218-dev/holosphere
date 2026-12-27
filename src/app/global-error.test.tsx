import { fireEvent, render, screen } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

import GlobalError from './global-error';

vi.mock('next/font/google', () => ({ IBM_Plex_Sans_JP: () => ({ variable: 'plex' }) }));

const reload = vi.fn();
const openAt = (pathname: string) => {
  vi.stubGlobal('location', { pathname, href: `http://localhost${pathname}`, reload });
  // It has its own <html>, so it is the whole document.
  render(<GlobalError />, { container: document as unknown as HTMLElement });
};

describe('global-error.tsx (#528)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    reload.mockClear();
  });

  it.each([
    ['/en/music', 'en', 'HoloSphere is having a moment'],
    ['/ja/talents/sora', 'ja', 'HoloSphere は少し不調です'],
  ])('at %s, is in the language of the address', (pathname, lang, heading) => {
    openAt(pathname);
    expect(document.documentElement).toHaveAttribute('lang', lang);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(heading);
    expect(screen.getByRole('link')).toHaveAttribute('href', `/${lang}`);
  });

  it('is in the default language at an address without one, and on the server', () => {
    openAt('/nowhere');
    const lang = document.documentElement.lang;
    expect(renderToString(<GlobalError />)).toContain(`<html lang="${lang}"`);
  });

  it('reloads the page once, and shows that it is trying', () => {
    openAt('/ja/music');
    const button = screen.getByRole('button', { name: 'もう一度試す' });
    fireEvent.click(button);
    expect(button).toHaveAttribute('aria-busy', 'true');
    fireEvent.click(button);
    expect(reload).toHaveBeenCalledTimes(1);
  });
});

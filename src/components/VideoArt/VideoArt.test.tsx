import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { VideoArt } from './VideoArt';

const image = (container: HTMLElement) => {
  const el = container.querySelector('img');
  if (!el) throw new Error('no image');
  return el;
};

describe('VideoArt', () => {
  it('loads the YouTube file directly, largest first', () => {
    const { container } = render(<VideoArt videoId="abc" shape="tall" size="lg" />);
    expect(image(container)).toHaveAttribute(
      'src',
      'https://i.ytimg.com/vi_webp/abc/maxresdefault.webp',
    );
    expect(image(container).parentElement).not.toHaveClass('h-[133.34%]');
  });

  it('moves down the list on errors and crops out the bars, then shows the placeholder', () => {
    const { container } = render(<VideoArt videoId="abc" shape="tall" size="lg" />);
    fireEvent.error(image(container));
    expect(image(container).getAttribute('src')).toContain('sddefault');
    expect(image(container).parentElement).toHaveClass('h-[133.34%]');
    fireEvent.error(image(container));
    fireEvent.error(image(container));
    expect(screen.getByTestId('music-thumbnail-fallback')).toBeInTheDocument();
  });

  it('starts again from the best file when the video changes', () => {
    const { container, rerender } = render(<VideoArt videoId="abc" shape="wide" size="lg" />);
    fireEvent.error(image(container));
    rerender(<VideoArt videoId="xyz" shape="wide" size="lg" />);
    expect(image(container).getAttribute('src')).toContain('xyz/maxresdefault');
    rerender(<VideoArt videoId="abc" shape="wide" size="lg" />);
    expect(image(container).getAttribute('src')).toContain('abc/maxresdefault');
  });

  it('starts again when the size changes', () => {
    const { container, rerender } = render(<VideoArt videoId="abc" shape="wide" size="lg" />);
    fireEvent.error(image(container));
    rerender(<VideoArt videoId="abc" shape="wide" size="md" />);
    expect(image(container).getAttribute('src')).toContain('sddefault');
  });

  it('treats the 120px grey placeholder as missing', async () => {
    const { container } = render(<VideoArt videoId="abc" shape="wide" size="lg" />);
    const el = image(container);
    Object.defineProperty(el, 'naturalWidth', { value: 120 });
    fireEvent.load(el);
    // next/image reports a load once the picture has been decoded.
    await waitFor(() => expect(image(container).getAttribute('src')).toContain('sddefault'));
  });

  it('shows the placeholder without an id', () => {
    render(<VideoArt videoId="" shape="wide" />);
    expect(screen.getByTestId('music-thumbnail-fallback')).toBeInTheDocument();
  });
});

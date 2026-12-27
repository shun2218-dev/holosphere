import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import ErrorBoundary from '@/app/[lang]/error';

let pathname = '/ja/music';
vi.mock('next/navigation', () => ({ usePathname: () => pathname }));

describe('error.tsx (#528)', () => {
  beforeEach(() => {
    pathname = '/ja/music';
  });

  it('has the warning icon, and its button fetches the page again', () => {
    const retry = vi.fn();
    render(<ErrorBoundary error={new Error('x')} retry={retry} />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'HoloSphere は少し不調です',
    );
    expect(screen.getByTestId('icon-warning')).toHaveAttribute('aria-hidden', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'もう一度試す' }));
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it('is in the language of the address', () => {
    pathname = '/en/music';
    render(<ErrorBoundary error={null} retry={vi.fn()} />);
    expect(screen.getByRole('heading')).toHaveTextContent('HoloSphere is having a moment');
  });
});

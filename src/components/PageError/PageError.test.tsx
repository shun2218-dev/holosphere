import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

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

  describe('each failure', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });
    afterEach(() => {
      vi.useRealTimers();
    });
    const body = () => screen.getByText('データを読み込めませんでした。');
    const heldBack = () => body().closest('[aria-hidden="true"]') !== null;
    const wait = () => act(() => vi.advanceTimersByTime(100));
    const page = (key: number) => <ErrorBoundary key={key} error={null} retry={vi.fn()} />;

    it('is put into an area that is already there, so it is read out', () => {
      render(page(0));
      const area = screen.getByRole('status');
      expect(area).toContainElement(body());
      expect(heldBack()).toBe(true);
      const first = body();
      wait();
      expect(screen.getByRole('status')).toBe(area);
      expect(heldBack()).toBe(false);
      expect(body()).not.toBe(first);
    });

    // What Next does: the failed retry renders a new error page.
    it('is read out again on a new page after a failed retry, with the focus on the button', async () => {
      let end: () => void = () => {};
      const pending = () => new Promise<void>((resolve) => (end = resolve));
      const { rerender } = render(<ErrorBoundary key={0} error={null} retry={pending} />);
      wait();
      const pressed = screen.getByRole('button');
      pressed.focus();
      fireEvent.click(pressed);
      rerender(page(1));
      expect(screen.getByRole('button')).not.toBe(pressed);
      expect(screen.getByRole('button')).toHaveFocus();
      expect(heldBack()).toBe(true);
      wait();
      expect(heldBack()).toBe(false);
      // React holds every later transition back until this one ends.
      await act(async () => end());
    });

    it('is read out again when the page stays while it tries', async () => {
      let end: () => void = () => {};
      const retry = () => new Promise<void>((resolve) => (end = resolve));
      render(<ErrorBoundary error={null} retry={retry} />);
      wait();
      const first = body();
      fireEvent.click(screen.getByRole('button'));
      expect(heldBack()).toBe(true);
      await act(async () => end());
      wait();
      expect(heldBack()).toBe(false);
      expect(body()).not.toBe(first);
    });

    it('leaves the focus alone the first time', () => {
      render(page(0));
      wait();
      expect(document.body).toHaveFocus();
    });
  });
});

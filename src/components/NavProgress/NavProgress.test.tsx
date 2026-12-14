import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { NavProgress } from './NavProgress';
import { FADE_MS, navProgress, SHOW_AFTER_MS } from './nav-progress';

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  act(() => {
    navProgress.finish();
    vi.advanceTimersByTime(FADE_MS);
  });
  vi.useRealTimers();
});

describe('NavProgress', () => {
  it('is idle until a navigation starts, and the page is not dimmed', () => {
    render(<NavProgress />);
    expect(screen.getByTestId('nav-progress')).toHaveAttribute('data-state', 'idle');
    expect(screen.getByTestId('nav-progress')).toHaveAttribute('aria-hidden', 'true');
    expect(document.documentElement).not.toHaveAttribute('data-nav-pending');
  });

  it('shows after 0.1s and dims the page, then fades when the route commits', () => {
    render(<NavProgress />);
    act(() => navProgress.start());
    expect(screen.getByTestId('nav-progress')).toHaveAttribute('data-state', 'waiting');
    expect(document.documentElement).not.toHaveAttribute('data-nav-pending');

    act(() => vi.advanceTimersByTime(SHOW_AFTER_MS));
    expect(screen.getByTestId('nav-progress')).toHaveAttribute('data-state', 'shown');
    expect(document.documentElement).toHaveAttribute('data-nav-pending');

    act(() => navProgress.finish());
    expect(screen.getByTestId('nav-progress')).toHaveAttribute('data-state', 'finishing');
    // The new page is not dimmed while the bar fades.
    expect(document.documentElement).not.toHaveAttribute('data-nav-pending');

    act(() => vi.advanceTimersByTime(FADE_MS));
    expect(screen.getByTestId('nav-progress')).toHaveAttribute('data-state', 'idle');
  });

  it('keeps the bar but stops dimming once the route commits and the page still loads (#497)', () => {
    render(<NavProgress />);
    let loaded: () => void = () => {};
    act(() => navProgress.start());
    act(() => vi.advanceTimersByTime(SHOW_AFTER_MS));
    expect(document.documentElement).toHaveAttribute('data-nav-pending');

    act(() =>
      navProgress.commit((done) => {
        loaded = done;
        return () => {};
      }),
    );
    expect(screen.getByTestId('nav-progress')).toHaveAttribute('data-state', 'shown');
    // The new page's skeleton is not dimmed.
    expect(document.documentElement).not.toHaveAttribute('data-nav-pending');

    act(() => loaded());
    expect(screen.getByTestId('nav-progress')).toHaveAttribute('data-state', 'finishing');
  });
});

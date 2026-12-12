import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  createNavProgress,
  FADE_MS,
  GIVE_UP_MS,
  isAnotherPage,
  navProgress,
  onRouterTransitionStart,
  routeCommitted,
  SHOW_AFTER_MS,
} from './nav-progress';

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('createNavProgress', () => {
  it('shows nothing for a navigation that commits within 0.1s', () => {
    const bar = createNavProgress();
    const seen: string[] = [];
    bar.subscribe(() => seen.push(bar.getPhase()));

    bar.start();
    vi.advanceTimersByTime(SHOW_AFTER_MS - 1);
    bar.finish();
    vi.advanceTimersByTime(1000);

    expect(seen).toEqual(['waiting', 'idle']);
  });

  it('shows the bar once a navigation has taken 0.1s', () => {
    const bar = createNavProgress();
    bar.start();
    vi.advanceTimersByTime(SHOW_AFTER_MS - 1);
    expect(bar.getPhase()).toBe('waiting');
    vi.advanceTimersByTime(1);
    expect(bar.getPhase()).toBe('shown');
  });

  it('fades the bar out when the route commits, then goes idle', () => {
    const bar = createNavProgress();
    bar.start();
    vi.advanceTimersByTime(SHOW_AFTER_MS);
    bar.finish();
    expect(bar.getPhase()).toBe('finishing');
    vi.advanceTimersByTime(FADE_MS - 1);
    expect(bar.getPhase()).toBe('finishing');
    vi.advanceTimersByTime(1);
    expect(bar.getPhase()).toBe('idle');
  });

  it('counts the threshold from the first click when another starts before it', () => {
    const bar = createNavProgress();
    bar.start();
    vi.advanceTimersByTime(60);
    bar.start();
    vi.advanceTimersByTime(SHOW_AFTER_MS - 60);
    expect(bar.getPhase()).toBe('shown');
  });

  it('shows again at once when a navigation starts while the bar fades', () => {
    const bar = createNavProgress();
    bar.start();
    vi.advanceTimersByTime(SHOW_AFTER_MS);
    bar.finish();
    bar.start();
    expect(bar.getPhase()).toBe('shown');
    // The fade that was going doesn't end the new one.
    vi.advanceTimersByTime(FADE_MS);
    expect(bar.getPhase()).toBe('shown');
  });

  it('lets go of a navigation that never commits', () => {
    const bar = createNavProgress();
    bar.start();
    vi.advanceTimersByTime(GIVE_UP_MS - 1);
    expect(bar.getPhase()).toBe('shown');
    vi.advanceTimersByTime(1 + FADE_MS);
    expect(bar.getPhase()).toBe('idle');
  });

  it('ignores a commit with no navigation going', () => {
    const bar = createNavProgress();
    const listener = vi.fn();
    bar.subscribe(listener);
    bar.finish();
    expect(listener).not.toHaveBeenCalled();
    expect(bar.getPhase()).toBe('idle');
  });

  it('stops telling a listener that unsubscribed', () => {
    const bar = createNavProgress();
    const listener = vi.fn();
    const unsubscribe = bar.subscribe(listener);
    unsubscribe();
    bar.start();
    expect(listener).not.toHaveBeenCalled();
  });
});

describe('isAnotherPage', () => {
  const here = 'https://example.com/ja/talents?view=roster#top';

  it('is true for another path or another query', () => {
    expect(isAnotherPage('/ja/music', here)).toBe(true);
    expect(isAnotherPage('/ja/talents?view=collab', here)).toBe(true);
    expect(isAnotherPage('/ja/talents', here)).toBe(true);
  });

  it('is false for the page shown, or a section of it', () => {
    expect(isAnotherPage('/ja/talents?view=roster', here)).toBe(false);
    expect(isAnotherPage('/ja/talents?view=roster#branch-JP', here)).toBe(false);
    expect(isAnotherPage('https://example.com/ja/talents?view=roster', here)).toBe(false);
  });
});

describe('onRouterTransitionStart', () => {
  afterEach(() => {
    navProgress.finish();
    vi.advanceTimersByTime(FADE_MS);
  });

  it('starts the bar for another page, and the commit ends it', () => {
    routeCommitted('http://localhost:3000/ja/talents');
    onRouterTransitionStart('/ja/talents?view=collab');
    vi.advanceTimersByTime(SHOW_AFTER_MS);
    expect(navProgress.getPhase()).toBe('shown');

    routeCommitted('http://localhost:3000/ja/talents?view=collab');
    expect(navProgress.getPhase()).toBe('finishing');
  });

  it('does not start it for a link to a section of the page shown', () => {
    routeCommitted('http://localhost:3000/ja/talents/miko');
    onRouterTransitionStart('/ja/talents/miko#songs');
    vi.advanceTimersByTime(SHOW_AFTER_MS);
    expect(navProgress.getPhase()).toBe('idle');
  });

  it('ends it when a navigation goes back to the page shown before the last one arrived', () => {
    routeCommitted('http://localhost:3000/ja/talents');
    onRouterTransitionStart('/ja/talents?view=collab');
    vi.advanceTimersByTime(SHOW_AFTER_MS);
    onRouterTransitionStart('/ja/talents');
    expect(navProgress.getPhase()).toBe('finishing');
  });

  it('starts it for back/forward, whose address has already changed', () => {
    routeCommitted('http://localhost:3000/ja/talents?view=collab');
    // Next passes the new address, which the window already shows.
    onRouterTransitionStart('http://localhost:3000/ja/talents');
    vi.advanceTimersByTime(SHOW_AFTER_MS);
    expect(navProgress.getPhase()).toBe('shown');
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  canonicalRoute,
  createNavProgress,
  FADE_MS,
  GIVE_UP_MS,
  isAnotherPage,
  navProgress,
  onRouterTransitionStart,
  routeCommitted,
  SHOW_AFTER_MS,
  waitForPlaceholders,
} from './nav-progress';

/** Lets a MutationObserver's callback run. */
const observed = () => new Promise<void>((resolve) => queueMicrotask(resolve));

/** A page whose `<main>` holds `html`, the way the new route commits it. */
function page(html: string) {
  document.body.innerHTML = `<header><div data-loading-placeholder></div></header><main>${html}</main>`;
  return document.querySelector('main') as HTMLElement;
}

afterEach(() => {
  document.body.innerHTML = '';
});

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

  it('goes on after the commit until the page has loaded, without dimming it (#497)', () => {
    const bar = createNavProgress();
    let loaded: () => void = () => {};
    bar.start();
    vi.advanceTimersByTime(SHOW_AFTER_MS);
    expect(bar.isCommitted()).toBe(false);

    bar.commit((done) => {
      loaded = done;
      return () => {};
    });
    expect(bar.getPhase()).toBe('shown');
    expect(bar.isCommitted()).toBe(true);

    loaded();
    expect(bar.getPhase()).toBe('finishing');
    expect(bar.isCommitted()).toBe(false);
  });

  it('counts the 0.1s from the click when the route commits before it and the page still loads', () => {
    const bar = createNavProgress();
    bar.start();
    vi.advanceTimersByTime(15);
    bar.commit(() => () => {});
    expect(bar.getPhase()).toBe('waiting');
    vi.advanceTimersByTime(SHOW_AFTER_MS - 16);
    expect(bar.getPhase()).toBe('waiting');
    vi.advanceTimersByTime(1);
    expect(bar.getPhase()).toBe('shown');
  });

  it('shows nothing when the page has loaded by the commit', () => {
    const bar = createNavProgress();
    const seen: string[] = [];
    bar.subscribe(() => seen.push(bar.getPhase()));
    const stop = vi.fn();
    bar.start();
    bar.commit((done) => {
      done();
      return stop;
    });
    vi.advanceTimersByTime(1000);
    expect(seen.filter((phase, index) => phase !== seen[index - 1])).toEqual(['waiting', 'idle']);
    expect(stop).toHaveBeenCalledOnce();
  });

  it('lets go of a page that never loads, and stops waiting for it', () => {
    const bar = createNavProgress();
    const stop = vi.fn();
    bar.start();
    vi.advanceTimersByTime(SHOW_AFTER_MS);
    bar.commit(() => stop);
    vi.advanceTimersByTime(GIVE_UP_MS - SHOW_AFTER_MS - 1);
    expect(bar.getPhase()).toBe('shown');
    vi.advanceTimersByTime(1);
    expect(bar.getPhase()).toBe('finishing');
    expect(stop).toHaveBeenCalledOnce();
    expect(bar.isCommitted()).toBe(false);
  });

  it('stops waiting for the last page when another navigation starts', () => {
    const bar = createNavProgress();
    const stop = vi.fn();
    let loaded: () => void = () => {};
    bar.start();
    vi.advanceTimersByTime(SHOW_AFTER_MS);
    bar.commit((done) => {
      loaded = done;
      return stop;
    });
    bar.start();
    expect(stop).toHaveBeenCalledOnce();
    expect(bar.getPhase()).toBe('shown');
    // Before its route commits, the page being left dims again.
    expect(bar.isCommitted()).toBe(false);
    // A late word that the last page loaded doesn't end this one.
    loaded();
    expect(bar.getPhase()).toBe('shown');
  });

  it('ignores a commit with no navigation going, and does not wait', () => {
    const bar = createNavProgress();
    const wait = vi.fn(() => () => {});
    bar.commit(wait);
    expect(wait).not.toHaveBeenCalled();
    expect(bar.getPhase()).toBe('idle');
    expect(bar.isCommitted()).toBe(false);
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

describe('canonicalRoute', () => {
  it('writes the same page one way', () => {
    const base = 'https://example.com/ja/talents';
    expect(canonicalRoute('/ja/talents?q=a%20b', base)).toBe(
      canonicalRoute('/ja/talents?q=a+b', base),
    );
    expect(canonicalRoute('/ja/talents?a=1&b=2', base)).toBe(
      canonicalRoute('/ja/talents?b=2&a=1', base),
    );
    expect(canonicalRoute('/ja/talents?q=%E3%81%82', base)).toBe(
      canonicalRoute('/ja/talents?q=あ', base),
    );
    expect(canonicalRoute('/ja/talents?#top', base)).toBe('https://example.com/ja/talents');
  });

  it('keeps pages with other values apart', () => {
    const base = 'https://example.com/';
    expect(canonicalRoute('/ja/talents?q=a', base)).not.toBe(
      canonicalRoute('/ja/talents?q=b', base),
    );
    expect(canonicalRoute('/ja/talents?q=a+b', base)).not.toBe(
      canonicalRoute('/ja/talents?q=a%2Bb', base),
    );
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

  it('does not start it for the page shown with its query written another way (#490)', () => {
    // On /ja/talents?q=a%20b, the active 「すべて」 chip links to ?q=a+b.
    routeCommitted('http://localhost:3000/ja/talents?q=a%20b');
    onRouterTransitionStart('/ja/talents?q=a+b');
    vi.advanceTimersByTime(SHOW_AFTER_MS);
    expect(navProgress.getPhase()).toBe('idle');
  });

  it('ends it when the commit writes the query another way than the link', () => {
    routeCommitted('http://localhost:3000/ja/talents');
    onRouterTransitionStart('/ja/talents?q=a%20b&branch=jp');
    vi.advanceTimersByTime(SHOW_AFTER_MS);
    routeCommitted('http://localhost:3000/ja/talents?branch=jp&q=a+b');
    expect(navProgress.getPhase()).toBe('finishing');
  });

  it('keeps it when the signal hydrates mid-navigation and reports the page still shown', () => {
    routeCommitted('http://localhost:3000/ja/talents');
    onRouterTransitionStart('/ja/talents?view=collab');
    vi.advanceTimersByTime(SHOW_AFTER_MS);
    // The signal's first effect, before the new page arrived.
    routeCommitted('http://localhost:3000/ja/talents');
    expect(navProgress.getPhase()).toBe('shown');

    routeCommitted('http://localhost:3000/ja/talents?view=collab');
    expect(navProgress.getPhase()).toBe('finishing');
  });

  it('ends it on a redirect, which commits another address than the one asked for', () => {
    routeCommitted('http://localhost:3000/ja/talents');
    onRouterTransitionStart('/ja/orbit');
    vi.advanceTimersByTime(SHOW_AFTER_MS);
    routeCommitted('http://localhost:3000/ja/talents?view=collab');
    expect(navProgress.getPhase()).toBe('finishing');
  });

  it('ends back/forward when the page it goes to commits, not on a report of the page it left', () => {
    routeCommitted('http://localhost:3000/ja/talents?view=collab');
    onRouterTransitionStart('http://localhost:3000/ja/talents');
    vi.advanceTimersByTime(SHOW_AFTER_MS);
    routeCommitted('http://localhost:3000/ja/talents?view=collab');
    expect(navProgress.getPhase()).toBe('shown');
    routeCommitted('http://localhost:3000/ja/talents');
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

describe('waitForPlaceholders', () => {
  it('is done at once when the page has no placeholder in <main>', () => {
    // The nav's own placeholder, outside <main>, doesn't count.
    page('<h1>星街すいせい</h1>');
    const done = vi.fn();
    waitForPlaceholders(done);
    expect(done).toHaveBeenCalledOnce();
  });

  it('is done when the last placeholder in <main> goes', async () => {
    const main = page(
      '<section data-loading-placeholder></section><div><div data-loading-placeholder></div></div>',
    );
    const done = vi.fn();
    waitForPlaceholders(done);

    main.querySelector('section')?.replaceWith(document.createElement('h1'));
    await observed();
    expect(done).not.toHaveBeenCalled();

    main.querySelector('[data-loading-placeholder]')?.remove();
    await observed();
    expect(done).toHaveBeenCalledOnce();
  });

  it('waits for the content’s own placeholders, swapped in with it', async () => {
    const main = page('<div data-loading-placeholder></div>');
    const done = vi.fn();
    waitForPlaceholders(done);

    const content = document.createElement('section');
    content.innerHTML = '<h1>星街すいせい</h1><div data-loading-placeholder></div>';
    main.firstElementChild?.replaceWith(content);
    await observed();
    expect(done).not.toHaveBeenCalled();

    content.querySelector('[data-loading-placeholder]')?.remove();
    await observed();
    expect(done).toHaveBeenCalledOnce();
  });

  it('counts a <main> that is itself the placeholder', async () => {
    document.body.innerHTML = '<main data-loading-placeholder></main>';
    const done = vi.fn();
    waitForPlaceholders(done);
    document.body.innerHTML = '<main><h1>#歌ってみた</h1></main>';
    await observed();
    expect(done).toHaveBeenCalledOnce();
  });

  it('ignores an earlier page that Next keeps hidden (Activity)', async () => {
    // Next keeps up to 3 earlier pages in the document with `display: none`; one left
    // while it was loading keeps its placeholder (#497).
    document.body.innerHTML =
      '<main><div style="display: none"><div data-loading-placeholder></div></div>' +
      '<div hidden><div data-loading-placeholder></div></div><h1>楽曲</h1></main>';
    const done = vi.fn();
    waitForPlaceholders(done);
    expect(done).toHaveBeenCalledOnce();
  });

  it('is done when the loading page is hidden, as when the user leaves it', async () => {
    const main = page('<div id="old"><div data-loading-placeholder></div></div>');
    const done = vi.fn();
    waitForPlaceholders(done);
    main.querySelector<HTMLElement>('#old')?.style.setProperty('display', 'none');
    await observed();
    expect(done).toHaveBeenCalledOnce();
  });

  it('stops watching once told to', async () => {
    const main = page('<div data-loading-placeholder></div>');
    const done = vi.fn();
    const stop = waitForPlaceholders(done);
    stop();
    main.innerHTML = '';
    await observed();
    expect(done).not.toHaveBeenCalled();
  });
});

describe('a page that streams in after its route commits (#497)', () => {
  afterEach(() => {
    navProgress.finish();
    vi.advanceTimersByTime(FADE_MS);
  });

  it('keeps the bar until the skeleton is gone, and does not dim the new page', async () => {
    routeCommitted('http://localhost:3000/ja/talents/sora');
    onRouterTransitionStart('/ja/music');
    vi.advanceTimersByTime(15);
    const main = page('<div data-loading-placeholder class="animate-pulse"></div>');
    routeCommitted('http://localhost:3000/ja/music');
    expect(navProgress.isCommitted()).toBe(true);

    vi.advanceTimersByTime(SHOW_AFTER_MS);
    expect(navProgress.getPhase()).toBe('shown');

    main.innerHTML = '<h1>楽曲</h1>';
    await observed();
    expect(navProgress.getPhase()).toBe('finishing');
    expect(navProgress.isCommitted()).toBe(false);
  });

  it('shows nothing when the skeleton goes within 0.1s', async () => {
    routeCommitted('http://localhost:3000/ja/music');
    onRouterTransitionStart('/ja/talents');
    const main = page('<div data-loading-placeholder></div>');
    routeCommitted('http://localhost:3000/ja/talents');
    vi.advanceTimersByTime(60);
    main.innerHTML = '<h1>タレント</h1>';
    await observed();
    expect(navProgress.getPhase()).toBe('idle');
    vi.advanceTimersByTime(SHOW_AFTER_MS);
    expect(navProgress.getPhase()).toBe('idle');
  });

  it('does not start the bar for a placeholder that shows without a navigation', async () => {
    routeCommitted('http://localhost:3000/ja/talents');
    const main = page('<h1>タレント</h1>');
    // A boundary in the page shown suspends again and shows its fallback.
    main.insertAdjacentHTML('beforeend', '<div data-loading-placeholder></div>');
    await observed();
    vi.advanceTimersByTime(SHOW_AFTER_MS);
    expect(navProgress.getPhase()).toBe('idle');
  });

  it('stops watching once the navigation has ended', async () => {
    routeCommitted('http://localhost:3000/ja/music');
    onRouterTransitionStart('/ja/talents');
    vi.advanceTimersByTime(SHOW_AFTER_MS);
    const main = page('<div data-loading-placeholder></div>');
    routeCommitted('http://localhost:3000/ja/talents');
    main.innerHTML = '';
    await observed();
    vi.advanceTimersByTime(FADE_MS);
    expect(navProgress.getPhase()).toBe('idle');

    main.innerHTML = '<div data-loading-placeholder></div>';
    await observed();
    vi.advanceTimersByTime(SHOW_AFTER_MS);
    expect(navProgress.getPhase()).toBe('idle');
  });
});

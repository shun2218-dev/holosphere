import { act, render, screen } from '@testing-library/react';
import { type ReactNode, startTransition, use, useState } from 'react';
import { describe, expect, it } from 'vitest';

import { PageSuspense } from './PageSuspense';

/** A page whose data arrives when `arrive` is called, as the router's do. */
function pageWithData(title: string) {
  let arrive: () => void = () => {};
  const data = new Promise<string>((resolve) => {
    arrive = () => resolve(title);
  });
  function Body() {
    return <h1>{use(data)}</h1>;
  }
  return {
    page: (
      <PageSuspense as="main">
        <Body />
      </PageSuspense>
    ),
    arrive: () => act(async () => arrive()),
  };
}

let navigate: (page: ReactNode) => Promise<void>;
/** Changes pages in a Transition, as Next's router does. */
function Router({ first }: { first: ReactNode }) {
  const [page, setPage] = useState(first);
  navigate = (next) => act(async () => startTransition(() => setPage(next)));
  return page;
}

const placeholder = () => document.querySelector('[data-loading-placeholder]');

describe('PageSuspense in the browser (#618)', () => {
  it('keeps the page being left until the new one has its data', async () => {
    render(<Router first={<h1>ライブ</h1>} />);
    const talent = pageWithData('兎田ぺこら');

    await navigate(talent.page);
    expect(screen.getByRole('heading')).toHaveTextContent('ライブ');
    expect(screen.getByRole('heading')).toBeVisible();
    expect(placeholder()).toBeNull();

    await talent.arrive();
    expect(screen.getByRole('heading')).toHaveTextContent('兎田ぺこら');
    expect(placeholder()).toBeNull();
  });

  it('goes to the page asked for last, whichever arrives first', async () => {
    render(<Router first={<h1>ライブ</h1>} />);
    const music = pageWithData('楽曲');
    const tags = pageWithData('タグ');

    await navigate(music.page);
    await navigate(tags.page);
    await music.arrive();
    expect(screen.getByRole('heading')).toHaveTextContent('ライブ');

    await tags.arrive();
    expect(screen.getByRole('heading')).toHaveTextContent('タグ');
  });

  it('can leave for a page that is ready while another never arrives', async () => {
    render(<Router first={<h1>ライブ</h1>} />);
    await navigate(pageWithData('楽曲').page);
    await navigate(<h1>タグ</h1>);
    expect(screen.getByRole('heading')).toHaveTextContent('タグ');
  });
});

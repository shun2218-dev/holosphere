import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { TalentToc } from './TalentToc';

const ITEMS = [{ id: 'moments', label: '大きな出来事' }] as const;

function Page({ testId }: { testId: string }) {
  return (
    <main>
      <TalentToc items={ITEMS} label="このページの目次" />
      <section id="moments" data-testid={testId} />
    </main>
  );
}

describe('TalentToc', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    window.history.replaceState(null, '', '/');
  });

  it('scrolls smoothly to the section, on a page of its own too', () => {
    render(<Page testId="own" />);
    const scroll = vi.fn();
    screen.getByTestId('own').scrollIntoView = scroll;
    const click = fireEvent.click(screen.getByTestId('talent-toc-moments'));
    expect(click).toBe(false); // prevented
    expect(scroll).toHaveBeenCalledWith({ behavior: 'smooth', block: 'start' });
    expect(window.location.hash).toBe('#moments');
  });

  it("scrolls to this page's section when a hidden page's comes first", () => {
    render(
      <>
        <div hidden>
          <Page testId="hidden" />
        </div>
        <Page testId="own" />
      </>,
    );
    const hiddenScroll = vi.fn();
    const ownScroll = vi.fn();
    screen.getByTestId('hidden').scrollIntoView = hiddenScroll;
    screen.getByTestId('own').scrollIntoView = ownScroll;
    const [, visibleLink] = screen.getAllByTestId('talent-toc-moments');
    const click = fireEvent.click(visibleLink);
    expect(click).toBe(false); // prevented
    expect(ownScroll).toHaveBeenCalledWith(expect.objectContaining({ block: 'start' }));
    expect(hiddenScroll).not.toHaveBeenCalled();
    expect(screen.getByTestId('own')).toHaveFocus();
    expect(window.location.hash).toBe('#moments');
  });

  it('leaves a modified click (new tab) alone', () => {
    render(
      <>
        <div hidden>
          <Page testId="hidden" />
        </div>
        <Page testId="own" />
      </>,
    );
    const ownScroll = vi.fn();
    screen.getByTestId('own').scrollIntoView = ownScroll;
    const [, visibleLink] = screen.getAllByTestId('talent-toc-moments');
    expect(fireEvent.click(visibleLink, { metaKey: true })).toBe(true);
    expect(ownScroll).not.toHaveBeenCalled();
  });
});

import { expect } from 'storybook/test';

/** For stories: the box to tap, and the focus ring, around a `focus-box` link (its `::before`). */
export const boxOf = (link: HTMLElement) => {
  const own = link.getBoundingClientRect();
  const before = getComputedStyle(link, '::before');
  const width = Number.parseFloat(before.width);
  const left = own.left + Number.parseFloat(before.left);
  return { left, right: left + width, top: own.top, width };
};

/** What the reader sees in the link: not the ring that shows while it loads, nor sr-only text. */
const contentOf = (link: HTMLElement) => {
  const rects = [...link.childNodes]
    .filter(
      (node) =>
        !(node instanceof HTMLElement && node.matches('.sr-only, [data-link-pending-ring]')),
    )
    .map((node) => {
      if (node instanceof Element) return node.getBoundingClientRect();
      const range = document.createRange();
      range.selectNode(node);
      return range.getBoundingClientRect();
    });
  return {
    left: Math.min(...rects.map((rect) => rect.left)),
    right: Math.max(...rects.map((rect) => rect.right)),
  };
};

/**
 * Each box is at least 44px each way with its content in the middle, a click at either
 * end reaches its link, and none covers part of the next one.
 */
export const boxesAreRoomy = async (links: HTMLElement[]) => {
  for (const [i, link] of links.entries()) {
    const box = boxOf(link);
    const { height } = link.getBoundingClientRect();
    await expect(height).toBeGreaterThanOrEqual(44);
    await expect(box.width).toBeGreaterThanOrEqual(44);
    const content = contentOf(link);
    await expect(Math.abs(content.left - box.left - (box.right - content.right))).toBeLessThan(1);
    // As tall as the link, so it never reaches into the line above or below.
    const before = getComputedStyle(link, '::before');
    await expect(Number.parseFloat(before.top)).toBe(0);
    await expect(Number.parseFloat(before.height)).toBeCloseTo(height, 0);
    for (const x of [box.left + 1, box.right - 1]) {
      const hit = document.elementFromPoint(x, box.top + height / 2);
      await expect(link.contains(hit)).toBe(true);
    }
    const next = links[i + 1] && boxOf(links[i + 1]);
    if (next && next.top === box.top) await expect(box.right).toBeLessThanOrEqual(next.left + 0.5);
  }
};

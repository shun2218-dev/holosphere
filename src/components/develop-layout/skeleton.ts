/**
 * The layout of rendered HTML without its words: each element's tag, classes and
 * inline style, nested (#431, #449 review). Used to check that a viewer on Japan's
 * clock, or one without JavaScript, gets the same layout on /en as before #431.
 */
export interface Skeleton {
  tag: string;
  classes: string[];
  style: string;
  children: Skeleton[];
}

const VIEWER_OTHER = 'viewer-other:';

/** The inline style as the browser reads it, however the HTML wrote it. */
const styleOf = (element: Element) =>
  element instanceof HTMLElement || element instanceof SVGElement ? element.style.cssText : '';

/** The skeleton of every element child of `root`, as it was before #431. */
export function skeletonOf(root: Element): Skeleton[] {
  return [...root.children].map((element) => ({
    tag: element.tagName.toLowerCase(),
    classes: [...element.classList].sort(),
    style: styleOf(element),
    children: skeletonOf(element),
  }));
}

/**
 * The skeleton a viewer without the head script's mark sees: what #431 shows only to a
 * viewer on another clock is left out.
 *
 * - An element that is `hidden` and only shown under `viewer-other:` is dropped: it is
 *   not displayed.
 * - Classes that apply only under `viewer-other:` are dropped: they do nothing.
 * - A `span` whose only classes applied under `viewer-other:` is replaced by its
 *   children: an inline span without classes doesn't change the layout.
 */
export function skeletonWithoutMark(root: Element): Skeleton[] {
  const out: Skeleton[] = [];
  for (const element of root.children) {
    const all = [...element.classList];
    const gated = all.filter((name) => name.includes(VIEWER_OTHER));
    if (all.includes('hidden') && gated.length > 0) continue;
    const classes = all.filter((name) => !name.includes(VIEWER_OTHER)).sort();
    const children = skeletonWithoutMark(element);
    const tag = element.tagName.toLowerCase();
    if (tag === 'span' && gated.length > 0 && classes.length === 0 && !styleOf(element)) {
      out.push(...children);
      continue;
    }
    out.push({ tag, classes, style: styleOf(element), children });
  }
  return out;
}

/** One line per element, indented by depth: `div.grid.gap-3 {style}`. */
export function linesOf(skeletons: Skeleton[], depth = 0): string[] {
  return skeletons.flatMap((node) => [
    `${' '.repeat(depth)}${[node.tag, ...node.classes].join('.')}${node.style ? ` {${node.style}}` : ''}`,
    ...linesOf(node.children, depth + 1),
  ]);
}

/** The skeleton of HTML a server rendered, read as the browser would. */
export function skeletonOfHtml(html: string, read: (root: Element) => Skeleton[]): Skeleton[] {
  const root = document.createElement('div');
  root.innerHTML = html;
  // React writes the pictures' preload `<link>`s first; a page has them in `<head>`.
  for (const link of root.querySelectorAll(':scope > link')) link.remove();
  return read(root);
}

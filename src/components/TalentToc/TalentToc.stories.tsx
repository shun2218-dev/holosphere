import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import { Backdrop } from '@/components/Backdrop/Backdrop';
import { putBack } from '@/components/SectionLink/put-back';
import { TalentTheme } from '@/components/TalentTheme/TalentTheme';
import { PageContainer } from '@/components/ui/PageContainer';
import { TALENT_SECTIONS, talentTocItems } from '@/domain/talent/talent-frame';
import { talentTheme } from '@/domain/talent/talent-theme';
import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';

import { TalentToc } from './TalentToc';

const all = Object.fromEntries(TALENT_SECTIONS.map((id) => [id, true]));

const meta = {
  title: 'Talent/TalentToc',
  component: TalentToc,
  parameters: { layout: 'fullscreen' },
  args: { items: talentTocItems(all, ja.talent.frame.toc), label: ja.talent.frame.toc.aria },
  decorators: [
    (Story) => (
      // 星街すいせい's colours, as on her page.
      <TalentTheme theme={talentTheme('#50E5F9')}>
        <PageContainer gap="md">
          <Story />
          {/* Something to scroll under it. */}
          <div className="h-[150vh] bg-white/[0.04]" />
        </PageContainer>
      </TalentTheme>
    ),
  ],
} satisfies Meta<typeof TalentToc>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The box to tap (and the focus ring) around a link: its `::before`, centred on the text. */
const boxOf = (link: HTMLElement) => {
  const text = link.getBoundingClientRect();
  const width = Number.parseFloat(getComputedStyle(link, '::before').width);
  const middle = text.left + text.width / 2;
  return { left: middle - width / 2, right: middle + width / 2, top: text.top, width };
};

/** Each box is big enough to tap, even 「歌」, and none covers part of the next one. */
const boxesAreRoomy = async (links: HTMLElement[]) => {
  for (const [i, link] of links.entries()) {
    const box = boxOf(link);
    await expect(link.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    await expect(box.width).toBeGreaterThanOrEqual(44);
    // As tall as the link, so it never reaches into the line above or below.
    const { top, height } = getComputedStyle(link, '::before');
    await expect(Number.parseFloat(top)).toBe(0);
    await expect(Number.parseFloat(height)).toBe(link.getBoundingClientRect().height);
    // A click at either end of the box reaches this link: it is where it's drawn.
    for (const x of [box.left + 1, box.right - 1]) {
      await expect(document.elementFromPoint(x, box.top + 22)).toBe(link);
    }
    const next = links[i + 1] && boxOf(links[i + 1]);
    if (next && next.top === box.top) await expect(box.right).toBeLessThanOrEqual(next.left + 0.5);
  }
};

/** Every section, in page order, each a link to its id. */
export const Populated: Story = {
  play: async ({ canvasElement }) => {
    const nav = within(canvasElement).getByRole('navigation', { name: 'このページの目次' });
    const links = within(nav).getAllByRole('link');
    await expect(links.map((link) => link.getAttribute('href'))).toEqual(
      TALENT_SECTIONS.map((id) => `#${id}`),
    );
    await expect(nav).toHaveStyle({ position: 'sticky' });
    await boxesAreRoomy(links);
    // The first label starts where the page's content does.
    const list = within(nav).getByRole('list');
    await expect(links[0].getBoundingClientRect().left).toBe(list.getBoundingClientRect().left);
  },
};

/** On a phone, the links wrap onto a second line instead of running off the side. */
export const OnAPhone: Story = {
  globals: { viewport: { value: 'mobile1' } },
  play: async ({ canvasElement }) => {
    const nav = within(canvasElement).getByTestId('talent-toc');
    await expect(nav.scrollWidth).toBeLessThanOrEqual(nav.clientWidth);
    const tops = new Set(
      within(nav)
        .getAllByRole('link')
        .map((link) => Math.round(link.getBoundingClientRect().top)),
    );
    await expect(tops.size).toBeGreaterThan(1);
    await boxesAreRoomy(within(nav).getAllByRole('link'));
  },
};

/** The page's scroll padding, which keeps what a link or focus scrolls to clear of it. */
const keepsTargetsClear = async (nav: HTMLElement) => {
  const padding = Number.parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop);
  await expect(padding).toBeGreaterThan(nav.getBoundingClientRect().height);
};

/**
 * In English, on the narrowest phone (320px), the labels take three lines: still no
 * sideways scrolling, and the page's scroll padding is taller than all three.
 */
export const InEnglishOnAPhone: Story = {
  globals: { viewport: { value: 'mobile1' } },
  args: { items: talentTocItems(all, en.talent.frame.toc), label: en.talent.frame.toc.aria },
  play: async ({ canvasElement }) => {
    const nav = within(canvasElement).getByTestId('talent-toc');
    await expect(nav.scrollWidth).toBeLessThanOrEqual(nav.clientWidth);
    await keepsTargetsClear(nav);
  },
};

/** On a PC it is one line, and the scroll padding is smaller but still clears it. */
export const ScrollPaddingOnAPc: Story = {
  play: async ({ canvasElement }) => {
    const nav = within(canvasElement).getByTestId('talent-toc');
    await expect(nav.getBoundingClientRect().height).toBeLessThan(50);
    await keepsTargetsClear(nav);
  },
};

/** A computed colour's alpha: `oklab(… / 0.9)`, `rgba(…, 0.9)`, or 1 when it has none. */
const alphaOf = (color: string) => {
  const slash = color.match(/\/\s*([\d.]+)\s*\)$/);
  if (slash) return Number(slash[1]);
  const rgba = color.match(/^rgba\(.*,\s*([\d.]+)\)$/);
  if (rgba) return Number(rgba[1]);
  return color === 'transparent' ? 0 : 1;
};

/**
 * The widest of a computed `box-shadow`'s layers (`<colour> 0px 0px 0px <spread>px`).
 * Tailwind lays empty ring and inset layers in front of the one we set.
 */
const parseShadow = (computed: string) => {
  const layers = computed.split(/,(?![^(]*\))/).map(parseLayer);
  return layers.reduce((a, b) => (b.spread > a.spread ? b : a));
};

const parseLayer = (shadow: string) => {
  const lengths = shadow.match(/-?[\d.]+px/g) ?? [];
  const at = shadow.search(/\s-?[\d.]+px/);
  return {
    color: at > 0 ? shadow.slice(0, at).trim() : '',
    spread: Number.parseFloat(lengths[3] ?? '0'),
  };
};

/** A computed `inset(…)` clip's lengths in px (`vmax` worked out against the window). */
const clipInsets = (clip: string) => {
  const vmax = Math.max(window.innerWidth, window.innerHeight) / 100;
  return (clip.match(/inset\((.*)\)/)?.[1] ?? '').split(/\s+/).map((length) => {
    const value = Number.parseFloat(length);
    return length.endsWith('vmax') ? value * vmax : value;
  });
};

/**
 * Over the backdrop's artwork, as at the top of a talent page. On a screen wider than
 * the page (1440px and up) the band runs to both edges of the window, so its ends
 * aren't seen as square corners. It shows only while it is stuck, so at the top it doesn't
 * cut a strip across the art. Still no sideways scrolling.
 */
export const OverTheBackdrop: Story = {
  decorators: [
    (Story) => (
      <>
        <Backdrop art={[{ videoId: 'UpEPkPg8YP4', vertical: false }]} tone="faint" />
        <div className="h-48" />
        <Story />
      </>
    ),
  ],
  play: async ({ canvasElement }) => {
    const nav = within(canvasElement).getByTestId('talent-toc');
    const rect = nav.getBoundingClientRect();
    const band = getComputedStyle(nav, '::before');

    // Solid, but hidden until it is stuck (always there where the browser can't tell).
    await expect(alphaOf(band.backgroundColor)).toBe(1);
    const canTell = CSS.supports('container-type', 'scroll-state');
    await expect(band.opacity).toBe(canTell ? '0' : '1');

    // The shadow is the same colour, and spreads far enough to reach the window's left
    // and right edges (a shadow can't be hit-tested, so this checks the geometry).
    const { color, spread } = parseShadow(band.boxShadow);
    await expect(color).toBe(band.backgroundColor);
    await expect(rect.left - spread).toBeLessThanOrEqual(0);
    await expect(rect.right + spread).toBeGreaterThanOrEqual(window.innerWidth);
    // The clip lets it out sideways just as far, and not up or down.
    const [vertical, horizontal = vertical] = clipInsets(band.clipPath);
    await expect(vertical).toBe(0);
    await expect(rect.left + horizontal).toBeLessThanOrEqual(0);
    await expect(rect.right - horizontal).toBeGreaterThanOrEqual(window.innerWidth);

    // Only the band is clipped, never the links.
    await expect(getComputedStyle(nav).clipPath).toBe('none');
    const root = document.documentElement;
    await expect(root.scrollWidth).toBeLessThanOrEqual(root.clientWidth);
  },
};

/**
 * Stuck to the top with text and pictures passing under it: the band is solid, so none of
 * them show through it (#530).
 */
export const StuckOverContent: Story = {
  decorators: [
    (Story) => (
      <TalentTheme theme={talentTheme('#50E5F9')}>
        <Backdrop art={[{ videoId: 'UpEPkPg8YP4', vertical: false }]} tone="faint" />
        <PageContainer gap="md">
          <Story />
          <div className="text-2xl leading-loose">
            {Array.from({ length: 60 }, (_, i) => `${i + 1} 盛り上がった動画と再生数 `).join('')}
          </div>
        </PageContainer>
      </TalentTheme>
    ),
  ],
  beforeEach: putBack,
  play: async ({ canvasElement }) => {
    const nav = within(canvasElement).getByTestId('talent-toc');
    window.scrollTo(0, 300);
    await waitFor(() => expect(nav.getBoundingClientRect().top).toBe(0));
    const band = getComputedStyle(nav, '::before');
    await waitFor(() => expect(band.opacity).toBe('1'));
    await expect(alphaOf(band.backgroundColor)).toBe(1);
    await expect(alphaOf(parseShadow(band.boxShadow).color)).toBe(1);
  },
};

/** The same on a phone, where the bar is two lines tall. */
export const StuckOverContentOnAPhone: Story = {
  ...StuckOverContent,
  globals: { viewport: { value: 'mobile1' } },
};

/** At the top on a phone: the band already spans the screen, and nothing scrolls sideways. */
export const OverTheBackdropOnAPhone: Story = {
  ...OverTheBackdrop,
  globals: { viewport: { value: 'mobile2' } },
};

/** The first link reached with the keyboard: its focus ring is centred on 「歌」 and shows whole. */
export const FocusedFirstLink: Story = {
  decorators: OverTheBackdrop.decorators,
  play: async ({ canvasElement }) => {
    const first = within(canvasElement).getAllByRole('link')[0];
    await userEvent.tab();
    await expect(first).toHaveFocus();
    await expect(getComputedStyle(first, '::before').outlineStyle).toBe('solid');
    // Nothing on the table of contents itself clips it.
    const nav = within(canvasElement).getByTestId('talent-toc');
    await expect(getComputedStyle(nav).clipPath).toBe('none');
    await expect(getComputedStyle(nav).overflow).toBe('visible');
    // And with the bar stuck at the very top of the window, the ring's top edge still
    // fits inside it, not above the window.
    const ring = Number.parseFloat(getComputedStyle(first, '::before').outlineWidth);
    await expect(
      first.getBoundingClientRect().top - nav.getBoundingClientRect().top,
    ).toBeGreaterThanOrEqual(ring);
  },
};

/** Waits until the section has come to rest at the page's scroll padding, below the bar. */
const landsBelowTheBar = async (section: HTMLElement) => {
  const padding = Number.parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop);
  await waitFor(
    () => expect(Math.abs(section.getBoundingClientRect().top - padding)).toBeLessThan(2),
    { timeout: 3000 },
  );
};

/**
 * After going from one talent to another, Next keeps the page you left, hidden, with
 * the same section ids. Enter on a link still reaches this page's section, and the
 * keyboard goes on from there.
 */
export const AfterAnotherTalent: Story = {
  beforeEach: putBack,
  decorators: [
    (Story) => (
      <TalentTheme theme={talentTheme('#50E5F9')}>
        <div hidden>
          <PageContainer gap="md">
            <section id="moments" data-testid="hidden-moments" />
          </PageContainer>
        </div>
        <PageContainer gap="md">
          <Story />
          <div className="h-[120vh]" />
          <section id="moments" data-testid="own-moments" className="h-[60vh]">
            <h2>大きな出来事</h2>
          </section>
        </PageContainer>
      </TalentTheme>
    ),
  ],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const link = canvas.getByTestId('talent-toc-moments');
    link.focus();
    await userEvent.keyboard('{Enter}');
    const own = canvas.getByTestId('own-moments');
    await expect(own).toHaveFocus();
    // To the end: a scroll cut short here can also stop the next story's.
    await landsBelowTheBar(own);
  },
};

/**
 * A click scrolls smoothly to the section (#548). It ends clear of the table of contents:
 * at the page's scroll padding, just below the bar.
 */
export const JumpsToASection: Story = {
  beforeEach: putBack,
  decorators: [
    (Story) => (
      <TalentTheme theme={talentTheme('#50E5F9')}>
        <PageContainer gap="md">
          <Story />
          <div className="h-[120vh] shrink-0" />
          <section id="moments" data-testid="own-moments" className="h-[150vh] shrink-0">
            <h2 className="text-2xl">盛り上がった動画</h2>
          </section>
        </PageContainer>
      </TalentTheme>
    ),
  ],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByTestId('talent-toc-moments'));
    const section = canvas.getByTestId('own-moments');
    await landsBelowTheBar(section);
    const bar = canvas.getByTestId('talent-toc').getBoundingClientRect();
    await expect(section.getBoundingClientRect().top).toBeGreaterThanOrEqual(bar.bottom);
    await expect(getComputedStyle(section).outlineStyle).toBe('none');
  },
};

/** The same on a phone, where the bar is taller. */
export const JumpsToASectionOnAPhone: Story = {
  ...JumpsToASection,
  globals: { viewport: { value: 'mobile1' } },
};

/** Only the sections with content: someone with no songs, views or games yet. */
export const SomeSections: Story = {
  args: {
    items: talentTocItems(
      { moments: true, recent: true, direction: true, collab: true },
      ja.talent.frame.toc,
    ),
  },
  play: async ({ canvasElement }) => {
    const links = within(canvasElement).getAllByRole('link');
    await expect(links.map((link) => link.textContent)).toEqual([
      '盛り上がった動画',
      '最近の動画',
      '配信の傾向',
      'コラボ',
    ]);
  },
};

/** No sections: nothing at all, not an empty bar, and no scroll padding. */
export const Empty: Story = {
  args: { items: [] },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByTestId('talent-toc')).toBeNull();
    await expect(getComputedStyle(document.documentElement).scrollPaddingTop).toBe('auto');
  },
};

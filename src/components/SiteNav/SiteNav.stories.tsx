import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import { TalentTheme } from '@/components/TalentTheme/TalentTheme';
import { boxesAreRoomy } from '@/components/ui/focus-box-checks';
import { TALENTS } from '@/data/hololive';
import { talentTheme } from '@/domain/talent/talent-theme';
import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';

import { SiteNav } from './SiteNav';

const viewports = {
  w320: { name: '320px', styles: { width: '320px', height: '568px' }, type: 'mobile' },
  w390: { name: '390px', styles: { width: '390px', height: '844px' }, type: 'mobile' },
  w768: { name: '768px', styles: { width: '768px', height: '1024px' }, type: 'tablet' },
  w1280: { name: '1280px', styles: { width: '1280px', height: '760px' }, type: 'desktop' },
  w1920: { name: '1920px', styles: { width: '1920px', height: '1080px' }, type: 'desktop' },
} as const;

const width = (value: keyof typeof viewports) => ({ viewport: { value } });
/** The page the story is on. The App Router mock backs usePathname() and next/link. */
const at = (pathname: string, query: Record<string, string> = {}) => ({
  nextjs: { appDirectory: true, navigation: { pathname, query } },
});

const colorOf = (id: string) => TALENTS.find((talent) => talent.id === id)?.color ?? '';

const meta = {
  title: 'Site/SiteNav',
  component: SiteNav,
  parameters: { layout: 'fullscreen', viewport: { options: viewports }, ...at('/ja/music') },
  args: { lang: 'ja', labels: ja.nav },
  globals: width('w1280'),
  decorators: [
    (Story, { parameters }) => (
      <TalentTheme theme={parameters.talentId ? talentTheme(colorOf(parameters.talentId)) : null}>
        <Story />
        {/* Something behind the menu: taller than the window, so it scrolls. */}
        <main className="mx-auto h-[1600px] max-w-[1280px] px-5 md:px-10">
          <button type="button" data-testid="behind" className="min-h-11 underline">
            {parameters.lang === 'en' ? 'The page behind' : '後ろのページ'}
          </button>
        </main>
      </TalentTheme>
    ),
  ],
} satisfies Meta<typeof SiteNav>;

export default meta;
type Story = StoryObj<typeof meta>;

const inEnglish = { lang: 'en', labels: en.nav } as const;

const parts = (canvasElement: HTMLElement) => {
  const canvas = within(canvasElement);
  const dialog = canvas.getByTestId<HTMLDialogElement>('site-menu');
  const button = canvasElement.querySelector<HTMLButtonElement>('button[aria-haspopup="dialog"]');
  if (!button) throw new Error('menu button not found');
  return { canvas, dialog, menu: within(dialog), button };
};

/** Nothing on the page moves any more. */
const settled = async () => {
  await waitFor(() =>
    expect(document.getAnimations().filter((it) => it.playState === 'running')).toEqual([]),
  );
};

const openMenu = async (canvasElement: HTMLElement) => {
  const found = parts(canvasElement);
  await waitFor(async () => {
    // In a built Storybook, `play` can start before React listens.
    if (!found.dialog.open) await userEvent.click(found.button);
    await expect(found.dialog.open).toBe(true);
  });
  await settled();
  return found;
};

/** The box to press: a link's own, and its invisible `::before` where it has one. */
const pressBox = (link: Element) => {
  const { width, height } = link.getBoundingClientRect();
  const before = getComputedStyle(link, '::before');
  const size = (value: string) => Number.parseFloat(value) || 0;
  return {
    width: Math.max(width, size(before.width)),
    height: Math.max(height, size(before.height)),
  };
};

/** The menu in the window: its size, nothing cut off, and everything big enough to press. */
const fits = async ({ dialog, menu }: ReturnType<typeof parts>, drawer: number) => {
  const panel = dialog.querySelector('.site-menu-panel')?.getBoundingClientRect();
  await expect(panel?.width).toBeCloseTo(drawer, 0);
  await expect(panel?.right).toBeCloseTo(window.innerWidth, 0);
  await expect(panel?.height).toBeCloseTo(window.innerHeight, 0);
  const close = menu.getByRole('button').getBoundingClientRect();
  await expect([close.width, close.height]).toEqual([44, 44]);
  for (const link of menu.getAllByRole('link')) {
    const box = link.getBoundingClientRect();
    await expect(box.left).toBeGreaterThanOrEqual((panel?.left ?? 0) + 16);
    await expect(box.right).toBeLessThanOrEqual(window.innerWidth - 16);
    const press = pressBox(link);
    await expect(press.width, link.textContent ?? '').toBeGreaterThanOrEqual(44);
    await expect(press.height, link.textContent ?? '').toBeGreaterThanOrEqual(44);
  }
  await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
};

/** What the menu marks as the page shown, and as the section it is in. */
const marks = (dialog: HTMLElement) => {
  const accent = 'rgb(143, 227, 255)';
  const links = [...dialog.querySelectorAll<HTMLAnchorElement>('ul a')];
  return {
    page: links.filter((it) => it.getAttribute('aria-current') === 'page').map((it) => it.text),
    accent: links.filter((it) => getComputedStyle(it).color === accent).map((it) => it.text),
  };
};

/** Closed, on a PC: three sections, the other language and the button. Tags is in the menu. */
export const Closed: Story = {
  play: async ({ canvasElement }) => {
    const { canvas, dialog, button } = parts(canvasElement);
    const nav = within(canvas.getByRole('navigation', { name: 'メインメニュー' }));
    await expect(nav.getAllByRole('link').map((it) => it.textContent)).toEqual([
      'HoloSphere',
      'Music 楽曲',
      'Talents タレント',
      'Lives ライブ',
      'English',
    ]);
    // The Japanese words are only read out (#650).
    await expect(nav.getByRole('link', { name: 'Music 楽曲' })).toBeVisible();
    await expect(nav.getByText('楽曲').getBoundingClientRect().width).toBe(1);
    await expect(nav.getByTestId('nav-music')).toHaveAttribute('aria-current', 'page');
    await expect(dialog).not.toBeVisible();
    await expect(button).toHaveAccessibleName('メニュー');
    await expect(button.getBoundingClientRect().width).toBe(44);
    await expect(nav.getByTestId('nav-brand').closest('nav')?.offsetHeight).toBe(76);
    // The language can't be taken for the page shown: muted, no line.
    const english = nav.getByRole('link', { name: 'English' });
    await expect(english).toHaveStyle({ color: 'rgb(195, 205, 226)', textDecorationLine: 'none' });
  },
};

/** On the home page nothing is current. */
export const ClosedEnglish: Story = {
  args: inEnglish,
  parameters: { ...at('/en'), lang: 'en' },
  play: async ({ canvasElement }) => {
    const { canvas } = parts(canvasElement);
    await expect(canvas.getByTestId('nav-talents')).not.toHaveAttribute('aria-current');
    await expect(canvas.getByRole('link', { name: '日本語' })).toHaveAttribute('href', '/ja');
  },
};

/** A tablet still has everything a PC has. */
export const ClosedTabletEnglish: Story = {
  ...ClosedEnglish,
  globals: width('w768'),
};

const closedPhone: Story['play'] = async ({ canvasElement }) => {
  const { canvas, button } = parts(canvasElement);
  await expect(canvas.getByTestId('nav-music')).toBeVisible();
  await expect(canvas.getByTestId('nav-talents')).toBeVisible();
  await expect(canvas.getByTestId('nav-lives')).not.toBeVisible();
  await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  await expect(button.getBoundingClientRect().right).toBeLessThanOrEqual(window.innerWidth);
  await expect(canvas.getByTestId('nav-brand').closest('nav')?.offsetHeight).toBe(76);
  await boxesAreRoomy([canvas.getByTestId('nav-brand')]);
};

/** On a phone: two sections and the button. */
export const ClosedPhone: Story = { globals: width('w390'), play: closedPhone };

/** At 320px the logo is the mark only (#439), and it all still fits. */
export const ClosedNarrowPhone: Story = { globals: width('w320'), play: closedPhone };

export const ClosedNarrowPhoneEnglish: Story = {
  args: inEnglish,
  parameters: { ...at('/en/talents'), lang: 'en' },
  globals: width('w320'),
  play: closedPhone,
};

/** Open on a PC. The header's logo stays, dimmed; its links and button are gone. */
export const Open: Story = {
  play: async ({ canvasElement }) => {
    const found = await openMenu(canvasElement);
    const { canvas, dialog, menu, button } = found;
    await fits(found, 360);
    // Both words are in the link's name (#650).
    await expect(menu.getByRole('link', { name: 'Music 楽曲' })).toHaveStyle({ fontSize: '22px' });
    await expect(menu.getByText('Music')).toHaveAttribute('lang', 'en');
    await expect(menu.getByRole('link', { name: 'コラボ' })).toHaveStyle({ fontSize: '16px' });
    await expect(menu.getAllByRole('link').map((it) => it.textContent)).toEqual([
      'HoloSphere',
      'Music 楽曲',
      '曲の一覧',
      'Talents タレント',
      'アクティビティ',
      'コラボ',
      'Lives ライブ',
      'カレンダー',
      'Tags タグ',
      'hololive JP',
      'hololive EN',
      'hololive ID',
      'English',
    ]);
    await expect(menu.getByTestId('menu-brand')).toHaveAttribute('href', '/ja');
    await expect(marks(dialog)).toEqual({ page: ['Music 楽曲'], accent: ['Music 楽曲'] });
    await expect(button.parentElement).toHaveStyle({ opacity: '0' });
    await expect(canvas.getByTestId('nav-music').closest('.site-header-fade')).toHaveStyle({
      opacity: '0',
    });
    // The × is exactly where the button was.
    const box = (it: Element) => it.getBoundingClientRect();
    await expect(box(menu.getByRole('button')).x).toBeCloseTo(box(button).x, 0);
    await expect(box(menu.getByRole('button')).y).toBeCloseTo(box(button).y, 0);
  },
};

/** One view of the talents: the section has the accent, only the view has the line. */
export const OpenOnAView: Story = {
  parameters: at('/ja/talents', { view: 'collab', talent: 'pekora' }),
  play: async ({ canvasElement }) => {
    const { dialog, menu } = await openMenu(canvasElement);
    await waitFor(() =>
      expect(marks(dialog)).toEqual({ page: ['コラボ'], accent: ['Talents タレント', 'コラボ'] }),
    );
    // The other language keeps the view.
    await expect(menu.getByRole('link', { name: 'English' })).toHaveAttribute(
      'href',
      '/en/talents?view=collab&talent=pekora',
    );
  },
};

/** The longest words, on the calendar of the lives. */
export const OpenEnglish: Story = {
  args: inEnglish,
  parameters: { ...at('/en/lives', { view: 'calendar' }), lang: 'en' },
  play: async ({ canvasElement }) => {
    const found = await openMenu(canvasElement);
    await fits(found, 360);
    await expect(found.dialog.querySelector('[lang="en"]')).toBeNull();
    await waitFor(() =>
      expect(marks(found.dialog)).toEqual({ page: ['Calendar'], accent: ['Lives', 'Calendar'] }),
    );
  },
};

export const OpenTablet: Story = {
  globals: width('w768'),
  play: async ({ canvasElement }) => fits(await openMenu(canvasElement), 360),
};

/** A window wider than the page: the × goes to the drawer's corner. */
export const OpenWide: Story = {
  globals: width('w1920'),
  play: async ({ canvasElement }) => {
    const found = await openMenu(canvasElement);
    await fits(found, 360);
    const close = found.menu.getByRole('button').getBoundingClientRect();
    await expect(close.right).toBeCloseTo(document.documentElement.clientWidth - 32, 0);
  },
};

export const OpenPhone: Story = {
  globals: width('w390'),
  play: async ({ canvasElement }) => fits(await openMenu(canvasElement), 312),
};

export const OpenPhoneEnglish: Story = {
  ...OpenEnglish,
  globals: width('w390'),
  play: async ({ canvasElement }) => fits(await openMenu(canvasElement), 312),
};

/** The branches take two lines, and a short window scrolls inside the drawer. */
export const OpenNarrowPhone: Story = {
  globals: width('w320'),
  play: async ({ canvasElement }) => {
    const found = await openMenu(canvasElement);
    await fits(found, 256);
    // The drawer's own logo has room for its name here too.
    await expect(found.menu.getByText('Sphere').getBoundingClientRect().width).toBeGreaterThan(20);

    // The other language is below the window, and the drawer scrolls to it, not the page.
    const english = found.menu.getByRole('link', { name: 'English' });
    const list = english.closest('.overflow-y-auto');
    if (!list) throw new Error('the drawer does not scroll');
    await expect(english.getBoundingClientRect().top).toBeGreaterThan(window.innerHeight);
    const page = found.canvas.getByTestId('behind').getBoundingClientRect().top;
    list.scrollTo({ top: list.scrollHeight });
    await waitFor(() =>
      expect(english.getBoundingClientRect().bottom).toBeLessThanOrEqual(window.innerHeight),
    );
    await expect(found.canvas.getByTestId('behind').getBoundingClientRect().top).toBe(page);
    await expect(window.scrollY).toBe(0);
    // Back to the top, for whoever looks at the story.
    list.scrollTo({ top: 0 });
  },
};

export const OpenNarrowPhoneEnglish: Story = {
  ...OpenEnglish,
  globals: width('w320'),
  play: async ({ canvasElement }) => fits(await openMenu(canvasElement), 256),
};

/** On a talent's page the menu keeps the site's own colours. */
export const OpenOnATalentPage: Story = {
  parameters: { ...at('/ja/talents/achichi-mela'), talentId: 'achichi-mela' },
  play: async ({ canvasElement }) => {
    const { dialog } = await openMenu(canvasElement);
    await expect(marks(dialog)).toEqual({ page: [], accent: ['Talents タレント'] });
    await expect(dialog.querySelector('.site-menu-panel')).toHaveStyle({
      backgroundColor: 'rgb(11, 34, 99)',
    });
  },
};

export const OpenOnATalentPagePhone: Story = {
  ...OpenOnATalentPage,
  globals: width('w390'),
};

/** Every way to close it gives the focus back to the button and the page its scrolling. */
export const Closing: Story = {
  globals: width('w390'),
  play: async ({ canvasElement }) => {
    const { dialog, menu, button } = parts(canvasElement);
    const root = document.documentElement;
    // Stay on the story: only the press matters here.
    dialog.addEventListener('click', (event) => event.preventDefault(), { capture: true });
    const ways: [string, () => Promise<void> | void][] = [
      ['the ×', () => userEvent.click(menu.getByRole('button', { name: 'メニューを閉じる' }))],
      ['the page behind', () => userEvent.click(dialog)],
      ['the page shown', () => userEvent.click(menu.getByRole('link', { name: 'Music 楽曲' }))],
      ['another view', () => userEvent.click(menu.getByRole('link', { name: 'コラボ' }))],
      ['the logo', () => userEvent.click(menu.getByTestId('menu-brand'))],
      ['the browser', () => dialog.close()],
    ];
    for (const [name, close] of ways) {
      await openMenu(canvasElement);
      await expect(menu.getByRole('button'), name).toHaveFocus();
      await expect(button, name).toHaveAttribute('aria-expanded', 'true');
      await expect(getComputedStyle(root).overflowY, name).toBe('hidden');
      await close();
      await waitFor(() => expect(dialog.open, name).toBe(false));
      await waitFor(() => expect(button, name).toHaveAttribute('aria-expanded', 'false'));
      await expect(button, name).toHaveFocus();
      await expect(getComputedStyle(root).overflowY, name).not.toBe('hidden');
    }
    await settled();
    await expect(dialog).not.toBeVisible();
  },
};

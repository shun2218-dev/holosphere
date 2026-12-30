import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, userEvent, within } from 'storybook/test';
import { boxesAreRoomy, boxOf } from '@/components/ui/focus-box-checks';
import { LIST_PAGE } from '@/components/ui/list-page';
import { talentRef, videoRef } from '@/domain/view/refs';
import en from '@/i18n/dictionaries/en.json';
import ja from '@/i18n/dictionaries/ja.json';
import { cn } from '@/utils/cn';

import { type TagVideoItem, TagVideos } from './TagVideos';

const talent = talentRef(
  'tokino-sora',
  { name: 'ときのそら', color: '#245EFF' },
  '/ja/talents/tokino-sora',
);
// These ids aren't real, so the pictures end in their placeholder.
const videos = (count: number, patch: Partial<TagVideoItem> = {}): TagVideoItem[] =>
  Array.from({ length: count }, (_, index) => ({
    ...videoRef(`story${index}`, `【Minecraft】マイクラでかくれんぼ？ ${index + 1}`),
    talent,
    startedAt: '2026-10-22T03:00:00.000Z',
    durationMin: 76,
    ...patch,
  }));

const meta = {
  title: 'Tags/TagVideos',
  component: TagVideos,
  parameters: { layout: 'fullscreen', nextjs: { appDirectory: true } },
  decorators: [
    (Story) => (
      <div className={cn(LIST_PAGE, 'pt-8')}>
        <Story />
      </div>
    ),
  ],
  args: { videos: videos(27), locale: 'ja', labels: ja.tag.videos, empty: ja.tag.empty },
} satisfies Meta<typeof TagVideos>;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * Nothing runs off the side, no card overlaps the next, links are tall enough, and
 * every card after the large ones is as wide as the others.
 */
const checkCards = async (canvasElement: HTMLElement) => {
  const canvas = within(canvasElement);
  const root = document.documentElement;
  await expect(root.scrollWidth).toBeLessThanOrEqual(root.clientWidth);
  // On a phone the large pictures reach the edges of the screen, from 768px the page's (#641).
  const page = canvas.getByTestId('tag-recent').getBoundingClientRect();
  const wall = canvas.getByTestId('tag-videos-large').getBoundingClientRect();
  await expect([wall.left, wall.right]).toEqual(
    window.innerWidth < 768 ? [0, root.clientWidth] : [page.left, page.right],
  );
  for (const link of canvas.queryAllByRole('link', { name: talent.name })) {
    const { height } = link.getBoundingClientRect();
    await expect(Math.min(boxOf(link).width, height)).toBeGreaterThanOrEqual(44);
  }
  const rest = [...(canvas.queryByTestId('tag-videos-rest')?.children ?? [])];
  for (const card of rest) {
    await expect(getComputedStyle(card).gridColumn).toBe('auto');
    await expect(card.getBoundingClientRect().width).toBeCloseTo(
      rest[0].getBoundingClientRect().width,
      0,
    );
  }
  const boxes = canvas
    .getAllByTestId(/^video-art-/)
    .map((picture) => picture.getBoundingClientRect());
  for (const [index, box] of boxes.entries()) {
    await expect(box.width / box.height).toBeCloseTo(16 / 9, 1);
    for (const other of boxes.slice(index + 1)) {
      const apart =
        box.right <= other.left + 0.5 ||
        other.right <= box.left + 0.5 ||
        box.bottom <= other.top + 0.5;
      await expect(apart).toBe(true);
      // Pictures that share a row start at the same height.
      if (Math.abs(box.top - other.top) < 40) await expect(other.top).toBeCloseTo(box.top, 0);
    }
  }
};

/** Every edge of the ring is on top, so the picture doesn't cover it. */
const checkFocus = async (canvasElement: HTMLElement) => {
  const canvas = within(canvasElement);
  const link = canvas.getAllByTestId(/^tag-video-link-/)[0];
  await userEvent.tab();
  await expect(link).toHaveFocus();
  const [ring, ...others] = canvas
    .getAllByTestId('tag-video-focus')
    .filter((element) => getComputedStyle(element).visibility === 'visible')
    .filter((element) => getComputedStyle(element).display !== 'none');
  await expect(others).toHaveLength(0);
  const { outlineStyle, outlineWidth, outlineOffset } = getComputedStyle(ring);
  await expect([outlineStyle, outlineWidth, outlineOffset]).toEqual(['solid', '2px', '-2px']);
  // The outline covers the outer half of the border, which leaves a 2px dark line.
  const { borderTopStyle, borderTopWidth, borderTopColor } = getComputedStyle(ring);
  await expect([borderTopStyle, borderTopWidth, borderTopColor]).toEqual([
    'solid',
    '4px',
    getComputedStyle(document.documentElement).backgroundColor,
  ]);

  // The ring lets clicks through, so it can only be found without that.
  ring.style.pointerEvents = 'auto';
  const { left, right, top, bottom } = ring.getBoundingClientRect();
  await expect(left).toBeGreaterThanOrEqual(0);
  await expect(right).toBeLessThanOrEqual(document.documentElement.clientWidth);
  const [x, y] = [(left + right) / 2, (top + bottom) / 2];
  for (const [edgeX, edgeY] of [
    [left + 1, y],
    [right - 1, y],
    [x, top + 1],
    [x, bottom - 1],
  ]) {
    await expect(document.elementFromPoint(edgeX, edgeY)).toBe(ring);
  }
  ring.style.pointerEvents = '';
  const picture = canvas.getAllByTestId(/^video-art-/)[0].getBoundingClientRect();
  await expect([left, top, right]).toEqual([picture.left, picture.top, picture.right]);
  await expect(bottom).toBeGreaterThanOrEqual(picture.bottom);
};

export const Focused: Story = {
  args: { videos: videos(3) },
  play: async ({ canvasElement }) => checkFocus(canvasElement),
};

/** From 640px, the ring goes around the picture, and the title has its own outline. */
export const OneFocused: Story = {
  args: { videos: videos(1) },
  play: async ({ canvasElement }) => checkFocus(canvasElement),
};

/** The most the page shows: three large ones, then 24 that fill three or four columns. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('tag-videos-large').children).toHaveLength(3);
    const rest = canvas.getByTestId('tag-videos-rest');
    await expect(rest.children).toHaveLength(24);
    const columns = getComputedStyle(rest).gridTemplateColumns.split(' ').length;
    await expect(24 % columns).toBe(0);
    await checkCards(canvasElement);
  },
};

export const English: Story = { args: { locale: 'en', labels: en.tag.videos } };

/** The text is beside the picture from 640px, so there's no empty half. */
export const One: Story = {
  args: { videos: videos(1) },
  play: async ({ canvasElement }) => checkCards(canvasElement),
};

export const Two: Story = {
  args: { videos: videos(2) },
  play: async ({ canvasElement }) => checkCards(canvasElement),
};

export const Three: Story = {
  args: { videos: videos(3) },
  play: async ({ canvasElement }) => checkCards(canvasElement),
};

/** Two rows of two from 640px. */
export const Four: Story = {
  args: { videos: videos(4) },
  play: async ({ canvasElement }) => checkCards(canvasElement),
};

/** Two cards after the large ones, on the left. The rest of their row is empty. */
export const Five: Story = {
  args: { videos: videos(5) },
  play: async ({ canvasElement }) => checkCards(canvasElement),
};

export const Eight: Story = {
  args: { videos: videos(8) },
  play: async ({ canvasElement }) => checkCards(canvasElement),
};

export const TwentyFour: Story = {
  args: { videos: videos(24) },
  play: async ({ canvasElement }) => checkCards(canvasElement),
};

/** Long text, with no pictures, lengths or talent pages. */
export const LongAndUnknown: Story = {
  args: {
    videos: videos(8, {
      title: `${'W'.repeat(80)} ${'とても長いタイトル'.repeat(10)}`,
      talent: talentRef('a-talent-who-is-not-in-the-roster'.repeat(3)),
      durationMin: 0,
    }).map((video, index) => ({ ...video, id: `missing${index}` })),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByText('—')).toHaveLength(8);
    await expect(canvas.getAllByRole('link')).toHaveLength(8);
    await checkCards(canvasElement);
  },
};

/**
 * Names narrower than 44px (「AZKi」, 「火威青」) sit in the middle of their box, and still
 * start where the title does (#521).
 */
export const ShortNames: Story = {
  args: {
    videos: ['AZKi', 'IRyS', '火威青', '水宮枢'].map((name, index) => ({
      ...videos(4)[index],
      talent: talentRef(`short-${index}`, { name, color: '#245EFF' }, `/ja/talents/short-${index}`),
    })),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const links = canvas.getAllByRole('link').filter((link) => !link.dataset.testid);
    await expect(links).toHaveLength(4);
    for (const link of links) {
      link.scrollIntoView({ block: 'center' });
      await boxesAreRoomy([link]);
      const title = link.closest('article')?.querySelector('h3') as HTMLElement;
      await expect(link.getBoundingClientRect().left).toBe(title.getBoundingClientRect().left);
    }
    links[0].focus();
    await expect(getComputedStyle(links[0], '::before').outlineStyle).toBe('solid');
    await checkCards(canvasElement);
  },
};

export const ShortNamesPhone: Story = {
  ...ShortNames,
  globals: { viewport: { value: 'mobile1' } },
};

/** An id that can't have a picture always shows the placeholder, with its title. */
export const MissingPicture: Story = {
  args: { videos: [{ ...videos(1)[0], id: '' }] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('video-art-placeholder')).toBeVisible();
    await expect(canvas.getByRole('heading', { level: 3 })).toBeVisible();
  },
};

/** No videos: the heading and one line. The page never shows this: it says the same text itself. */
export const Empty: Story = {
  args: { videos: [] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { level: 2 })).toHaveTextContent('最近の配信');
    await expect(canvas.getByText('このタグが付いた配信はまだありません。')).toBeVisible();
    await expect(canvas.queryByRole('link')).toBeNull();
    await expect(canvas.queryByRole('list')).toBeNull();
  },
};

export const EmptyEnglish: Story = {
  args: { videos: [], locale: 'en', labels: en.tag.videos, empty: en.tag.empty },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('heading', { level: 2 })).toHaveTextContent('Recent streams');
    await expect(canvas.getByText('No streams have this tag yet.')).toBeVisible();
  },
};

const owner = (id: string, name: string, color: string, lang: string) =>
  talentRef(id, { name, color }, `/${lang}/talents/${id}`);

/** Videos of both talents who share a channel (#532): two names, each its own link. */
export const SharedChannel: Story = {
  args: {
    videos: videos(7, {
      talent: owner('fuwawa-abyssgard', 'フワワ・アビスガード', '#67B2FF', 'ja'),
      coOwner: owner('mococo-abyssgard', 'モココ・アビスガード', '#F7A6CA', 'ja'),
    }),
  },
  play: async ({ canvasElement }) => {
    await checkCards(canvasElement);
    const links = within(canvasElement).getAllByRole('link', { name: 'モココ・アビスガード' });
    await expect(links).toHaveLength(7);
    for (const link of links) {
      await expect(link).toHaveAttribute('href', '/ja/talents/mococo-abyssgard');
      await expect(link.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    }
  },
};

/** The same on a phone, in English. */
export const SharedChannelPhone: Story = {
  globals: { viewport: { value: 'mobile1' } },
  args: {
    videos: videos(7, {
      talent: owner('fuwawa-abyssgard', 'Fuwawa Abyssgard', '#67B2FF', 'en'),
      coOwner: owner('mococo-abyssgard', 'Mococo Abyssgard', '#F7A6CA', 'en'),
    }),
    locale: 'en',
    labels: en.tag.videos,
  },
  play: async ({ canvasElement }) => checkCards(canvasElement),
};

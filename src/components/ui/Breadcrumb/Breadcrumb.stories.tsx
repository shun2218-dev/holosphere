import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { Icon } from '@/components/ui/Icon';

import { Breadcrumb } from './Breadcrumb';

const meta = {
  title: 'UI/Breadcrumb',
  component: Breadcrumb,
  decorators: [
    (Story) => (
      <div className="p-8">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof Breadcrumb>;

export default meta;
type Story = StoryObj<typeof meta>;

/** From a talent's page back to the roster directory. */
export const BackToTalents: Story = {
  args: {
    href: '/en/talents',
    label: 'Back to talents',
    navLabel: 'Breadcrumb',
    testId: 'back-to-talents',
  },
  play: async ({ canvasElement }) => {
    const nav = within(canvasElement).getByRole('navigation', { name: 'Breadcrumb' });
    await expect(nav).toBeInTheDocument();
    const { height } = within(nav).getByRole('link').getBoundingClientRect();
    await expect(height).toBeGreaterThanOrEqual(44);
  },
};

/**
 * The link is 44px high without moving anything: its text and what follows are where a
 * plain 20px link would put them. What follows doesn't cover its lower edge.
 */
export const WithContentBelow: Story = {
  args: { href: '/en/talents', label: 'Back to talents', navLabel: 'Breadcrumb' },
  decorators: [
    (Story) => (
      <div className="grid grid-cols-2 gap-4">
        <div>
          <Story />
          <h1 data-testid="after" className="text-4xl leading-none">
            Songs, songs, songs, songs
          </h1>
        </div>
        <div>
          <nav>
            <span data-testid="plain" className="inline-flex items-center gap-1 text-sm">
              <Icon name="arrow-left" />
              Back to talents
            </span>
          </nav>
          <h1 data-testid="plain-after" className="text-4xl leading-none">
            Songs
          </h1>
        </div>
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const link = canvas.getByRole('link');
    const box = link.getBoundingClientRect();
    await expect(box.height).toBeGreaterThanOrEqual(44);
    for (const y of [box.top + 1, box.bottom - 1]) {
      const hit = document.elementFromPoint(box.left + box.width / 2, y);
      await expect(link.contains(hit)).toBe(true);
    }

    const top = (id: string) => canvas.getByTestId(id).getBoundingClientRect().top;
    await expect(top('after')).toBeCloseTo(top('plain-after'), 0);
    const textTop = (element: HTMLElement) => {
      const text = document.createRange();
      text.selectNode(element.lastChild as Node);
      return text.getBoundingClientRect().top;
    };
    await expect(textTop(link)).toBeCloseTo(textTop(canvas.getByTestId('plain')), 0);
  },
};

/** From a song hub back to the catalog. */
export const BackToMusic: Story = {
  args: { href: '/en/music', label: 'Back to Music', navLabel: 'Breadcrumb' },
};

/**
 * Boundary: Japanese copy, which is both longer and wraps differently. The row
 * stays a single inline link with the arrow tight against the first character.
 */
export const Japanese: Story = {
  args: { href: '/ja/talents', label: 'タレント一覧に戻る', navLabel: 'パンくずリスト' },
  play: async ({ canvasElement }) => {
    await expect(
      within(canvasElement).getByRole('navigation', { name: 'パンくずリスト' }),
    ).toBeInTheDocument();
  },
};

/**
 * Boundary: a label long enough to wrap. The arrow stays with the text rather
 * than being orphaned on its own line.
 */
export const LongLabel: Story = {
  args: {
    href: '/en/music',
    label: 'Back to the full music catalog, including covers, originals and karaoke',
    navLabel: 'Breadcrumb',
  },
  decorators: [
    (Story) => (
      <div className="max-w-[16rem]">
        <Story />
      </div>
    ),
  ],
};

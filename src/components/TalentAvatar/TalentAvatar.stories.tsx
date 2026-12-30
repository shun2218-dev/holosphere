import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, within } from 'storybook/test';

import { TALENT_PICTURES } from '@/data/talent-pictures';

import { TalentAvatar } from './TalentAvatar';

const pictureOf = (id: string) => {
  const found = TALENT_PICTURES.find((picture) => picture.talentId === id);
  return found ? { videoId: found.videoId, crop: found.crop } : undefined;
};

const meta = {
  title: 'Talents/TalentAvatar',
  component: TalentAvatar,
  args: { picture: pictureOf('hoshimachi-suisei'), color: '#50E5F9', size: 'md' },
} satisfies Meta<typeof TalentAvatar>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The square part of their `/talents` picture, in a 48px circle. */
export const Populated: Story = {
  play: async ({ canvasElement }) => {
    const avatar = within(canvasElement).getByTestId('talent-avatar');
    await expect(avatar).toHaveAttribute('aria-hidden', 'true');
    await expect(avatar.getBoundingClientRect().width).toBe(48);
    await expect(avatar.getBoundingClientRect().height).toBe(48);
  },
};

/** 32px, for a row in a list. */
export const Small: Story = {
  args: { picture: pictureOf('miko'), color: '#FF9CB4', size: 'sm' },
  play: async ({ canvasElement }) => {
    const avatar = within(canvasElement).getByTestId('talent-avatar');
    await expect(avatar.getBoundingClientRect().width).toBe(32);
  },
};

/** 112px from `md`: someone celebrated today on the activity view. */
export const Large: Story = {
  args: { picture: pictureOf('kureiji-ollie'), color: '#FD9BA8', size: 'lg' },
  play: async ({ canvasElement }) => {
    const avatar = within(canvasElement).getByTestId('talent-avatar');
    await expect(avatar.getBoundingClientRect().width).toBe(112);
  },
};

/** 88px on a phone. */
export const LargePhone: Story = {
  ...Large,
  globals: { viewport: { value: 'mobile1' } },
  play: async ({ canvasElement }) => {
    const avatar = within(canvasElement).getByTestId('talent-avatar');
    await expect(avatar.getBoundingClientRect().width).toBe(88);
  },
};

/** 48 × 64, all of the 3:4 picture: a row of the collaborators on a phone. */
export const Row: Story = {
  globals: { viewport: { value: 'mobile1' } },
  args: { picture: pictureOf('miko'), color: '#FF9CB4', size: 'row' },
  play: async ({ canvasElement }) => {
    const box = within(canvasElement).getByTestId('talent-avatar').getBoundingClientRect();
    await expect(box.width).toBe(48);
    await expect(box.height).toBe(64);
  },
};

/** A 64px square, in a row of `/lives`. */
export const Square: Story = {
  args: { size: 'square' },
  play: async ({ canvasElement }) => {
    const avatar = within(canvasElement).getByTestId('talent-avatar');
    await expect(avatar.getBoundingClientRect().width).toBe(64);
    await expect(avatar.getBoundingClientRect().height).toBe(64);
    await expect(getComputedStyle(avatar).borderRadius).toBe('0px');
  },
};

/** The smaller square of the calendar on `/lives`: 48px on phones, 40px from `sm`. */
export const SquareSmall: Story = {
  args: { size: 'squareSm' },
  play: async ({ canvasElement }) => {
    const box = within(canvasElement).getByTestId('talent-avatar').getBoundingClientRect();
    await expect(box.width).toBe(window.matchMedia('(min-width: 640px)').matches ? 40 : 48);
    await expect(box.height).toBe(box.width);
  },
};

/** A square as wide as its column, on a branch's page. */
export const SquareFill: Story = {
  args: { size: 'squareFill' },
  decorators: [
    (Story) => (
      <div style={{ width: 132 }}>
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    const avatar = within(canvasElement).getByTestId('talent-avatar');
    const box = avatar.getBoundingClientRect();
    await expect(box.width).toBe(132);
    await expect(box.height).toBe(132);
    await expect(getComputedStyle(avatar).borderRadius).toBe('0px');
  },
};

/** 3:4 and as wide as its column: the wall of a fes. on `/lives`. */
export const Wall: Story = {
  args: { size: 'wall' },
  decorators: [
    (Story) => (
      <div className="w-24">
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    const box = within(canvasElement).getByTestId('talent-avatar').getBoundingClientRect();
    await expect(box.width).toBe(96);
    await expect(box.height).toBe(128);
  },
};

/** A circle as wide as its box: the collab map sizes each one by itself. */
export const Fill: Story = {
  args: { size: 'fill' },
  decorators: [
    (Story) => (
      <div style={{ width: 120, height: 120 }}>
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    const avatar = within(canvasElement).getByTestId('talent-avatar');
    const box = avatar.getBoundingClientRect();
    await expect(box.width).toBe(120);
    await expect(box.height).toBe(120);
    await expect(getComputedStyle(avatar).borderRadius).not.toBe('0px');
  },
};

/** The same with no picture: their colour fills the circle. */
export const FillEmpty: Story = {
  args: { size: 'fill', picture: undefined, color: '#53B0FF' },
  decorators: Fill.decorators,
};

/** 3:4 and as wide as its column: a tile of the collaborators. */
export const Tile: Story = {
  args: { size: 'tile' },
  decorators: [
    (Story) => (
      <div style={{ width: 240 }}>
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    const box = within(canvasElement).getByTestId('talent-avatar').getBoundingClientRect();
    await expect(box.width).toBe(240);
    await expect(box.height).toBe(320);
  },
};

/** A tile with no picture yet: their colour, never a letter. */
export const TileEmpty: Story = {
  args: { size: 'tile', picture: undefined, color: '#53B0FF' },
  decorators: Tile.decorators,
};

/** No picture yet: a circle in their colour, never a letter. */
export const Empty: Story = {
  args: { picture: undefined, color: '#53B0FF' },
  play: async ({ canvasElement }) => {
    const panel = within(canvasElement).getByTestId('talent-avatar-colour');
    await expect(panel).toHaveStyle({ backgroundColor: 'rgb(83, 176, 255)' });
  },
};

/** A video that has no artwork: the colour takes its place. */
export const MissingArtwork: Story = {
  args: {
    picture: { videoId: 'missing-artwork', crop: { x: 0, y: 0, width: 405, squareY: 0 } },
    color: '#FF862E',
  },
};

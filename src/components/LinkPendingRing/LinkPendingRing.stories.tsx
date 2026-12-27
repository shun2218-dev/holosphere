import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import Link from 'next/link';
import { expect, waitFor, within } from 'storybook/test';

import { TalentAvatar } from '@/components/TalentAvatar/TalentAvatar';
import { Icon } from '@/components/ui/Icon';

import { LinkPendingRing, type LinkPendingRingProps } from './LinkPendingRing';
import { checkPendingAvatar } from './pending-avatar-checks';
import { showLinkPending } from './show-pending';

/** A link with the ring, as the tabs, chips and アバター use it. */
function RingInLink({ placement }: LinkPendingRingProps) {
  if (placement === 'avatar') {
    return (
      <div data-nav-person="" className="w-20">
        <Link
          href="/ja/talents?view=collab&talent=miko"
          className="relative block"
          data-testid="link"
        >
          {/* White: the picture the ring is hardest to see on. */}
          <span className="block aspect-square">
            <TalentAvatar color="#ffffff" size="fill" />
          </span>
          <LinkPendingRing placement="avatar" />
        </Link>
      </div>
    );
  }
  if (placement === 'icon') {
    return (
      <Link href="/ja/lives" className="relative grid size-6" data-testid="link" aria-label="外す">
        <Icon name="close" size="lg" />
        <LinkPendingRing placement="icon" />
      </Link>
    );
  }
  return placement === 'corner' ? (
    <Link
      href="/ja/talents?view=collab&talent=miko"
      className="relative block size-14"
      data-testid="link"
    >
      <span className="block size-14 rounded-full bg-inset" />
      <LinkPendingRing placement="corner" />
    </Link>
  ) : (
    <Link
      href="/ja/talents?view=collab"
      className="relative inline-flex min-h-11 items-center text-ink has-[[data-pending]]:text-accent"
      data-testid="link"
    >
      コラボ
      <LinkPendingRing />
    </Link>
  );
}

const meta = {
  title: 'Site/LinkPendingRing',
  component: RingInLink,
  parameters: { nextjs: { appDirectory: true } },
  decorators: [
    (Story) => (
      <div className="p-8">
        <Story />
      </div>
    ),
  ],
  args: { placement: 'end' },
} satisfies Meta<typeof RingInLink>;

export default meta;
type Story = StoryObj<typeof meta>;

const ringOf = (canvasElement: HTMLElement) =>
  within(canvasElement)
    .getByTestId('link')
    .querySelector('[data-link-pending-ring]') as HTMLElement;

/** Empty: not pressed. The ring is there but hidden, so nothing moves when it shows. */
export const Idle: Story = {
  play: async ({ canvasElement }) => {
    const ring = ringOf(canvasElement);
    await expect(ring).toHaveAttribute('aria-hidden', 'true');
    await expect(ring).not.toBeVisible();
  },
};

/** Pressed, after 0.1s: a ring after the label, which turns the accent. */
export const Pending: Story = {
  play: async ({ canvasElement }) => {
    showLinkPending(within(canvasElement).getByTestId('link'));
    await waitFor(() => expect(getComputedStyle(ringOf(canvasElement)).opacity).toBe('1'));
  },
};

/** On an icon's corner, on the page's colour. */
export const PendingCorner: Story = {
  args: { placement: 'corner' },
  play: Pending.play,
};

/** In place of an icon, which fades out (#612). */
export const PendingIcon: Story = {
  args: { placement: 'icon' },
  play: Pending.play,
};

/** On an アバター (#524): a dark veil over the circle, and a bigger ring in the middle. */
export const PendingAvatar: Story = {
  args: { placement: 'avatar' },
  play: async ({ canvasElement }) => {
    await checkPendingAvatar(within(canvasElement).getByTestId('link'));
  },
};

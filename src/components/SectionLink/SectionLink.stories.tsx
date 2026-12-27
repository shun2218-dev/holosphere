import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import { PageContainer } from '@/components/ui/PageContainer';

import { SectionLink } from './SectionLink';

const meta = {
  title: 'Site/SectionLink',
  component: SectionLink,
  parameters: { layout: 'fullscreen' },
  args: { section: 'moments', children: '盛り上がった動画', className: 'underline' },
  // A jump changes the address and the scroll: put both back for the next story.
  beforeEach: () => {
    const before = window.location.href;
    window.scrollTo(0, 0);
    return () => {
      window.history.replaceState(null, '', before);
      window.scrollTo(0, 0);
    };
  },
  decorators: [
    (Story) => (
      <PageContainer>
        <p>
          <Story />
        </p>
        <div data-testid="above" className="h-[150vh] shrink-0 bg-white/[0.04]" />
        <section id="moments" data-testid="moments" className="h-[150vh] shrink-0">
          <h2 className="text-2xl">盛り上がった動画</h2>
          <a href="https://example.com/">最初のリンク</a>
        </section>
      </PageContainer>
    ),
  ],
} satisfies Meta<typeof SectionLink>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Waits until the section has come to rest at the top of the window. */
const landsAtTheTop = (section: HTMLElement) =>
  waitFor(() => expect(Math.abs(section.getBoundingClientRect().top)).toBeLessThan(2), {
    timeout: 3000,
  });

/** A click scrolls to the section. No ring shows there, and Tab goes on inside it. */
export const Populated: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('link', { name: '盛り上がった動画' }));
    const section = canvas.getByTestId('moments');
    await expect(window.location.hash).toBe('#moments');
    await landsAtTheTop(section);
    await expect(section).toHaveFocus();
    await expect(getComputedStyle(section).outlineStyle).toBe('none');
    await userEvent.tab();
    await expect(canvas.getByRole('link', { name: '最初のリンク' })).toHaveFocus();
  },
};

/** Something above the section loads on the way: it still ends at the section. */
export const WhileThePageLoads: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('link', { name: '盛り上がった動画' }));
    await new Promise((resolve) => setTimeout(resolve, 100));
    canvas.getByTestId('above').style.height = '250vh';
    await landsAtTheTop(canvas.getByTestId('moments'));
  },
};

/** No such section on the page: only a plain link, and nothing moves. */
export const NoSuchSection: Story = {
  args: { section: 'games', children: 'ゲーム' },
  play: async ({ canvasElement }) => {
    const link = within(canvasElement).getByRole('link', { name: 'ゲーム' });
    await expect(link).toHaveAttribute('href', '#games');
    await expect(window.scrollY).toBe(0);
  },
};

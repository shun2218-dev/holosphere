import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { Activity, useState } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import { pairTheme, talentTheme } from '@/domain/talent/talent-theme';

import { TalentTheme } from './TalentTheme';

const Sample = () => (
  <div className="flex min-h-screen flex-col items-start gap-5 p-10 text-ink">
    <p className="font-light text-5xl text-accent">タレントの名前</p>
    <p className="text-muted">補助の文字</p>
    <button
      type="button"
      className="min-h-12 rounded-control bg-accent px-6 font-medium text-on-accent"
    >
      歌った曲を見る
    </button>
  </div>
);

const meta = {
  title: 'Talent/TalentTheme',
  component: TalentTheme,
  parameters: { layout: 'fullscreen' },
  args: { children: <Sample /> },
  decorators: [
    (Story) => (
      <div className="relative isolate">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof TalentTheme>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A colour that already reads well is used as it is. */
export const Populated: Story = { args: { theme: talentTheme('#FF9CB4') } };

/** The darkest registered colour is lightened until it can be read. */
export const VeryDark: Story = { args: { theme: talentTheme('#1D3467') } };

const PAIR = pairTheme('#F8F8F8', '#2233FB');

/**
 * A page about two talents (#400) with very different colours, near white and a
 * saturated blue: the background runs from one's page colour to the other's.
 */
export const Pair: Story = {
  args: { theme: PAIR?.page ?? null, gradient: PAIR },
  play: async () => {
    await expect(getComputedStyle(document.documentElement, '::before').backgroundImage).toContain(
      'linear-gradient',
    );
  },
};

/** The same pair on a phone. */
export const PairOnAPhone: Story = {
  ...Pair,
  globals: { viewport: { value: 'mobile1' } },
};

/** A colour that can't be read as `#rrggbb` keeps the site's colours. */
export const NoTheme: Story = {
  args: { theme: talentTheme('unknown') },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByTestId('talent-theme')).toBeNull();
  },
};

function LatePage({ shown }: { shown: string | null }) {
  const [late, setLate] = useState<'visible' | 'hidden'>('hidden');
  return (
    <>
      <button type="button" onClick={() => setLate(late === 'hidden' ? 'visible' : 'hidden')}>
        switch
      </button>
      <Activity mode={late === 'hidden' ? 'visible' : 'hidden'}>
        <TalentTheme theme={shown ? talentTheme(shown) : null}>shown</TalentTheme>
      </Activity>
      <Activity mode={late}>
        <TalentTheme theme={talentTheme('#2233FB')}>late</TalentTheme>
      </Activity>
    </>
  );
}

/**
 * Someone left before a talent's page had loaded, so Next first added it hidden.
 * Only a real browser applies `media`, so the colours themselves are checked here.
 */
export const AddedWhileHidden: Story = {
  args: { theme: null },
  render: () => <LatePage shown="#FF9CB4" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const accent = () =>
      getComputedStyle(document.documentElement).getPropertyValue('--hs-accent').trim();
    // Both are in the document before anything is switched.
    await waitFor(() => expect(canvas.getAllByTestId('talent-theme')).toHaveLength(2));
    await expect(accent()).toBe('#ff9cb4');
    await userEvent.click(canvas.getByRole('button', { name: 'switch' }));
    await waitFor(() => expect(accent()).toBe('#80a3fc'));
    await userEvent.click(canvas.getByRole('button', { name: 'switch' }));
    await waitFor(() => expect(accent()).toBe('#ff9cb4'));
  },
};

/** The same, on a page in the site's own colours. */
export const AddedWhileHiddenWithoutTheme: Story = {
  args: { theme: null },
  render: () => <LatePage shown={null} />,
  play: async ({ canvasElement }) => {
    await expect(await within(canvasElement).findAllByTestId('talent-theme')).toHaveLength(1);
    await expect(
      getComputedStyle(document.documentElement).getPropertyValue('--hs-accent').trim(),
    ).toBe('#8fe3ff');
  },
};

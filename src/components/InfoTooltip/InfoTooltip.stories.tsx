import type { Meta, StoryObj } from '@storybook/nextjs-vite';
import { expect, userEvent, within } from 'storybook/test';

import { InfoTooltip } from './InfoTooltip';

// InfoTooltip is a pure presentational "ⓘ" affordance: a real <button> that
// reveals an explanatory card on hover, focus, or click, and closes on
// mouse-leave, blur, or Escape (WCAG 1.4.13 dismissible). The stories below
// exercise its populated, empty (resting/closed), edge-case (long + non-ASCII),
// and localized states.
const meta = {
  title: 'UI/InfoTooltip',
  component: InfoTooltip,
  parameters: { layout: 'centered' },
  decorators: [
    (Story, { parameters }) => (
      // Generous room so the absolutely-positioned card (w-72,
      // rendered below the trigger) has space to appear during play tests.
      // `atRightEdge` pushes the trigger to the right edge of the screen instead.
      <div
        style={
          parameters.atRightEdge
            ? { display: 'flex', justifyContent: 'flex-end', padding: 16, minHeight: 260 }
            : { padding: 24, minHeight: 200, width: 'min(360px, calc(100vw - 32px))' }
        }
      >
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
          <span>Engagement density</span>
          <Story />
        </span>
      </div>
    ),
  ],
  args: {
    label: 'About engagement density',
    children:
      'Median likes + comments per 1,000 views — a size-neutral read of how strongly an audience reacts.',
  },
} satisfies Meta<typeof InfoTooltip>;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * Populated: hovering the trigger reveals the card. `aria-expanded` and
 * `aria-describedby` stay in sync with the open state, and unhovering closes it.
 */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const trigger = canvas.getByRole('button', { name: 'About engagement density' });

    // Resting state: collapsed, no described-by, no tooltip in the DOM.
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await expect(trigger).not.toHaveAttribute('aria-describedby');
    await expect(canvas.queryByRole('tooltip')).not.toBeInTheDocument();

    // Hover opens the card and wires up the accessible description.
    await userEvent.hover(trigger);
    const tooltip = await canvas.findByRole('tooltip');
    await expect(trigger).toHaveAttribute('aria-expanded', 'true');
    await expect(trigger.getAttribute('aria-describedby')).toBe(tooltip.getAttribute('id'));
    await expect(tooltip).toHaveTextContent(/median likes \+ comments/i);

    // Unhover closes it (mouse-leave dismisses, no dead gap left open).
    await userEvent.unhover(trigger);
    await expect(canvas.queryByRole('tooltip')).not.toBeInTheDocument();
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
  },
};

/** Open: left open, so the card itself can be checked by eye. */
export const Open: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    canvas.getByRole('button', { name: 'About engagement density' }).focus();
    await expect(await canvas.findByRole('tooltip')).toBeVisible();
  },
};

/**
 * Empty: the resting/closed state with no explanatory content. Only the trigger
 * renders — there is no tooltip card in the DOM until the user interacts, and an
 * empty body opens without crashing.
 */
export const Empty: Story = {
  args: { children: '' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const trigger = canvas.getByRole('button', { name: 'About engagement density' });

    // At rest: the trigger is the only thing rendered.
    await expect(trigger).toBeInTheDocument();
    await expect(canvas.queryByRole('tooltip')).not.toBeInTheDocument();

    // Opening an empty tooltip still yields a (blank) card, not an error.
    await userEvent.hover(trigger);
    const tooltip = await canvas.findByRole('tooltip');
    await expect(tooltip).toHaveTextContent('');
    await userEvent.unhover(trigger);
  },
};

/**
 * Edge cases: very long, non-ASCII (Japanese) content. The card must render the
 * full text, and Escape must dismiss it while the trigger holds focus
 * (WCAG 1.4.13 — keyboard-dismissible without moving focus).
 */
export const EdgeCases: Story = {
  args: {
    label: 'エンゲージメント密度について',
    children:
      'エンゲージメント密度は、1,000 回の再生あたりの「高評価 + コメント」の中央値です。チャンネルの規模に左右されないよう設計されており、小さな推しでも視聴者の反応の強さが正当に評価されます。長い説明文でもカードが折り返して読みやすく表示され、レイアウトが崩れないことを確認するための、意図的にとても長い日本語のテキストです。',
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const trigger = canvas.getByRole('button', { name: 'エンゲージメント密度について' });

    // Focusing the trigger opens the card (keyboard users), showing the full JP body.
    trigger.focus();
    const tooltip = await canvas.findByRole('tooltip');
    await expect(trigger).toHaveAttribute('aria-expanded', 'true');
    await expect(tooltip).toHaveTextContent(/意図的にとても長い日本語のテキスト/);

    // Escape dismisses without moving focus away from the trigger.
    await userEvent.keyboard('{Escape}');
    await expect(canvas.queryByRole('tooltip')).not.toBeInTheDocument();
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await expect(trigger).toHaveFocus();
  },
};

/**
 * Localized: a fully Japanese trigger label and body. The accessible name comes
 * from the localized `label`, so assistive tech announces it in the UI language.
 */
export const Localized: Story = {
  args: {
    label: '記念日バッジについて',
    children: 'デビュー記念日や配信本数の節目に自動で付与されるバッジです。',
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // The localized label is the button's accessible name.
    await expect(canvas.getByRole('button', { name: '記念日バッジについて' })).toBeInTheDocument();
  },
};

/**
 * Edge case (#361): the trigger sits at the right edge of the screen, as the ⓘ
 * beside a card heading can on a 320–390px phone. Starting at the trigger, the
 * w-72 card would run off the screen; it is moved left, and is at most the
 * viewport less a 16px gutter, so it stays inside the screen at every width.
 */
export const AtRightEdge: Story = {
  parameters: { layout: 'fullscreen', atRightEdge: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    canvas.getByRole('button', { name: 'About engagement density' }).focus();
    const tooltip = await canvas.findByRole('tooltip');
    await expect(tooltip).toBeVisible();
    const box = tooltip.getBoundingClientRect();
    const viewport = document.documentElement.clientWidth;
    await expect(box.left).toBeGreaterThanOrEqual(16 - 0.5);
    await expect(box.right).toBeLessThanOrEqual(viewport - 16 + 0.5);
  },
};
